import {codexActivity} from './codex-activity.js'
import { copyFile, lstat, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir, homedir } from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import type { AgentDefinitionType } from '../domain/agent-definition.type.js'
import { EMPTY_TOKEN_USAGE } from '../domain/agent-execution-metrics.type.js'
import { buildExternalMcpServers } from './agent-mcp-servers.factory.js'
import type { AgentMcpServersEnvironmentType } from './agent-mcp-servers-environment.schema.js'
import { CodexRpcError, openCodexServer } from './codex-app-server.js'
import { CommandFailure, makeCodexTools, type CodexImageResultType } from './codex-tools.js'
import { restoreOptionalFields, toStrictJsonSchema } from './codex-output-schema.js'

// Pasta, dentro do worktree da tarefa, onde o agente e o Hermes acham as imagens geradas (o Codex grava fora dela).
export const WORKSPACE_IMAGES_DIRECTORY = '.nous-contexto/imagens'

type LocalRun = {
  prompt:string; instructions:string; workspace:string; skillsRoot:string; home?:string; model?:string; sessionId?:string
  // Pasta onde as imagens geradas são gravadas; ausente = geração de imagem desligada.
  imagesDirectory?:string
  // Projeto de AGENT_NATIVE_PROJECTS: o Codex roda na pasta dele e carrega AGENTS.md, .agents/skills e .codex/hooks.json, como o dono abrindo o Codex lá.
  nativeProject?:boolean
  mcpEnvironment:AgentMcpServersEnvironmentType
  observe?:(event:import('../domain/activity.js').Observation)=>void
  onSession:(id:string,model:string)=>Promise<void>; onTool:(name:string)=>Promise<void>
}
const quota = z.object({
  ordinaryUsageAllowed:z.boolean().nullish(),
  rateLimits:z.object({rateLimitReachedType:z.string().nullish(),spendControlReached:z.boolean().nullish()}).optional(),
})
const messageItem=z.object({type:z.literal('agentMessage'),text:z.string(),phase:z.string().nullish()})
const imageItem=z.object({type:z.literal('imageGeneration'),status:z.string().nullish(),savedPath:z.string().nullish(),result:z.string().nullish(),failure:z.object({type:z.string()}).nullish()})
const usage=z.object({tokenUsage:z.object({last:z.object({inputTokens:z.number(),cachedInputTokens:z.number(),outputTokens:z.number(),cacheWriteInputTokens:z.number().optional()})})})

function mcpConfig(definition:AgentDefinitionType<unknown>,settings:AgentMcpServersEnvironmentType,env:NodeJS.ProcessEnv, inherited:Record<string,unknown>) {
  const servers:Record<string,unknown>=Object.fromEntries(Object.keys(inherited).map(name=>[name,{enabled:false}]))
  for(const [name,config] of Object.entries(buildExternalMcpServers(definition.mcpServers??[],settings))){
    const id='thiago_agent_'+name
    if(id in inherited) throw new Error('Reserved Codex MCP server name already exists: '+id)
    const common={enabled:true,enabled_tools:definition.mcpServers?.find(s=>s.server===name)?.tools,default_tools_approval_mode:'approve'}
    if(config.type==='http'){
      const headers:Record<string,string>={}
      for(const [header,value] of Object.entries(config.headers??{})){
        const variable='THIAGO_MCP_'+name+'_'+header.replace(/-/g,'_')
        env[variable]=value; headers[header]=variable
      }
      servers[id]={...common,url:config.url,env_http_headers:headers}
    } else if (!config.type || config.type==='stdio') {
      Object.assign(env,config.env)
      servers[id]={...common,command:config.command,args:config.args,env_vars:Object.keys(config.env??{})}
    }
  }
  return servers
}

export async function runLocalCodex<Output>(definition:AgentDefinitionType<Output>,run:LocalRun){
  const workspace=await realpath(run.workspace)
  const env:NodeJS.ProcessEnv={HOME:homedir(), PATH:process.env.PATH, CODEX_HOME:run.home??process.env.CODEX_HOME, XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}
  const tools=makeCodexTools(definition,workspace,run.skillsRoot)
  // Resolve secret header / stdio environment references before starting the child.
  const configured=mcpConfig(definition,run.mcpEnvironment,env,{})
  const cwd=run.nativeProject?workspace:await mkdtemp(path.join(tmpdir(),'thiago-codex-'))
  const server=openCodexServer(env,cwd,{imageGeneration:Boolean(run.imagesDirectory)})
  const observeItem=codexActivity(run.observe)
  const generatedFiles:string[]=[]
  let imageFailure:string|undefined
  try {
    await server.request('initialize',{clientInfo:{name:'thiago_agent',version:'1'},capabilities:{experimentalApi:true}})
    server.send({method:'initialized'})
    const limits=await server.request('account/rateLimits/read',{}).catch((error:unknown)=>{
      if(error instanceof CodexRpcError) return {}
      throw error
    })
    const snapshot=quota.parse(limits)
    if(snapshot.ordinaryUsageAllowed===false || (snapshot.ordinaryUsageAllowed!==true && (snapshot.rateLimits?.rateLimitReachedType || snapshot.rateLimits?.spendControlReached))) throw new Error('Codex usage limit reached')
    const {config}=z.object({config:z.object({mcp_servers:z.record(z.string(),z.unknown()).nullish()})}).parse(await server.request('config/read',{includeLayers:false,cwd}))
    const inherited=config.mcp_servers??{}
    if(Object.keys(configured).some(name=>name in inherited)) throw new Error('Reserved Codex MCP name is already configured')
    const mcp_servers={...Object.fromEntries(Object.keys(inherited).map(name=>[name,{enabled:false}])),...configured}
    const web=definition.allowedTools.includes('WebSearch')
    const common={
      cwd, runtimeWorkspaceRoots:[], sandbox:'read-only', approvalPolicy:'never',modelProvider:'openai',model:run.model,
      developerInstructions:run.instructions,config:{mcp_servers,web_search:web?'live':'disabled',...(run.nativeProject?{}:{project_doc_max_bytes:0})},
    }
    const started=run.sessionId
      ? await server.request('thread/resume',{...common,threadId:run.sessionId})
      : await server.request('thread/start',{...common,environments:[],selectedCapabilityRoots:[],dynamicTools:Array.from(tools.values(),t=>t.spec)})
    const {thread,model}=z.object({thread:z.object({id:z.string()}),model:z.string()}).parse(started)
    const sessionId='codex:'+thread.id
    await run.onSession(sessionId,model)
    const schema=definition.outputSchema && z.toJSONSchema(definition.outputSchema)
    await server.request('turn/start',{threadId:thread.id,environments:[],input:[{type:'text',text:run.prompt,text_elements:[]}], outputSchema:schema && toStrictJsonSchema(schema)})
    let answer:string|undefined
    let turns=0
    const tokenUsage={...EMPTY_TOKEN_USAGE}
    for(;;){
      const msg=await server.next()
      const params=msg.params??{}
      if(msg.id!==undefined && msg.method){
        if(msg.method!=='item/tool/call' || params.threadId!==thread.id){
          server.send({id:msg.id,error:{code:-32601,message:'Request not authorized by worker'}})
          continue
        }
        const name=String(params.tool)
        const tool=tools.get(name)
        let text='Tool not declared for this role',success=false,image:CodexImageResultType|undefined
        let failure:CommandFailure|undefined
        const action={id:typeof params.callId==='string'?params.callId:String(msg.id),tool:name,input:params.arguments}
        run.observe?.({...action,phase:'requested'})
        if(tool){
          await run.onTool(name)
          run.observe?.({...action,phase:'running'})
          try { const result=await tool.call(params.arguments); image=isImageResult(result)?result:undefined; text=image?'Image '+image.path:typeof result==='string'?result:JSON.stringify(result);success=true }
          catch(error){ if(error instanceof CommandFailure)failure=error; text=error instanceof Error?error.message:'Tool failed' }
        }
        const exitCode = name==='RunCommand' && success ? 0 : failure?.exitCode
        run.observe?.({
          ...action,output:text,exitCode,
          phase:failure?.interrupted?'unknown':success?'success':'failed',
        })
        server.send({id:msg.id,result:{success,contentItems:[...(image?[{type:'inputImage',imageUrl:image.imageUrl}]:[]),{type:'inputText',text:text.slice(0,100000)}]}})
        continue
      }
      if(params.threadId!==thread.id) continue
      if(msg.method==='thread/tokenUsage/updated'){
        const {last}=usage.parse(params).tokenUsage
        tokenUsage.inputTokens+=Math.max(0,last.inputTokens-last.cachedInputTokens)
        tokenUsage.cacheReadInputTokens+=last.cachedInputTokens
        tokenUsage.cacheCreationInputTokens+=last.cacheWriteInputTokens??0
        tokenUsage.outputTokens+=last.outputTokens
        if(++turns>definition.maxTurns) throw new Error('Codex reached the agent turn limit')
      }
      observeItem(msg.method,params)
      if(msg.method==='item/completed'){
        const parsed=messageItem.safeParse(params.item)
        if(parsed.success && parsed.data.phase!=='commentary') answer=parsed.data.text
        const mcp=z.object({type:z.literal('mcpToolCall'),tool:z.string()}).safeParse(params.item)
        if(mcp.success) await run.onTool(mcp.data.tool)
        const image=imageItem.safeParse(params.item)
        if(image.success && run.imagesDirectory){
          await run.onTool('image_generation')
          // Recusa do filtro de segurança volta como status failed, sem failure: o modelo recebe o erro e ajusta o pedido.
          if(image.data.failure) imageFailure=image.data.failure.type
          else if(image.data.status==='failed') continue
          else { const saved=await saveGeneratedImage(image.data,run.imagesDirectory,generatedFiles.length+1); if(saved){ generatedFiles.push(saved); await shareImageWithWorkspace(saved,image.data.savedPath,workspace) } }
        }
      }
      if(msg.method==='turn/completed'){
        const turn=z.object({status:z.string(),error:z.object({message:z.string()}).nullish()}).parse(params.turn)
        if(turn.status!=='completed') throw new Error(turn.error?.message??'Codex turn '+turn.status)
        if(answer===undefined) throw new Error('Codex returned no final answer')
        if(imageFailure && !generatedFiles.length) throw new Error('Codex image generation failed: '+imageFailure)
        const output=definition.outputSchema? definition.outputSchema.parse(restoreOptionalFields(JSON.parse(answer),schema)):answer as Output
        return {output,sessionId,turns:Math.max(1,turns),tokenUsage,...(generatedFiles.length?{generatedFiles}:{})}
      }
    }
  } finally {server.close();if(!run.nativeProject) await rm(cwd,{recursive:true,force:true})}
}

// O app-server entrega a imagem gravada (savedPath) ou o conteúdo em base64 (result). As duas viram arquivo na pasta da execução.
export async function saveGeneratedImage(image:{savedPath?:string|null;result?:string|null},directory:string,index:number):Promise<string|undefined>{
  if(!image.savedPath && !image.result) return undefined
  await mkdir(directory,{recursive:true,mode:0o700})
  const target=path.join(directory,`imagem-${index}${path.extname(image.savedPath??'')||'.png'}`)
  if(image.savedPath) await copyFile(image.savedPath,target)
  else await writeFile(target,Buffer.from(image.result!,'base64'),{mode:0o600})
  return target
}

// Mesmo nome que a ferramenta informou ao modelo. Só em worktree (.git é arquivo): na pasta real do projeto, a cópia mexeria no que o dono usa.
// O .gitignore próprio mantém as imagens fora do commit da tarefa.
export async function shareImageWithWorkspace(saved:string,originalPath:string|null|undefined,workspace:string):Promise<string|undefined>{
  const gitEntry=await lstat(path.join(workspace,'.git')).catch(()=>undefined)
  if(!gitEntry?.isFile()) return undefined
  const directory=path.join(workspace,WORKSPACE_IMAGES_DIRECTORY)
  await mkdir(directory,{recursive:true})
  await writeFile(path.join(directory,'.gitignore'),'*\n')
  const target=path.join(directory,path.basename(originalPath??saved))
  await copyFile(saved,target)
  return target
}

function isImageResult(result: unknown): result is CodexImageResultType {
  return typeof result === 'object' && result !== null && (result as { kind?: unknown }).kind === 'image' && typeof (result as { imageUrl?: unknown }).imageUrl === 'string'
}
