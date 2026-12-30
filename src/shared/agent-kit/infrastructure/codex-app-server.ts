import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { z } from 'zod'

const envelope = z.object({
  id: z.union([z.number(), z.string()]).optional(), method: z.string().optional(),
  // Notificação não tem result; no Zod 4, z.unknown() sem optional() torna o campo obrigatório.
  result: z.unknown().optional(), error: z.object({code:z.number(), message:z.string()}).optional(),
  params: z.record(z.string(), z.unknown()).optional(),
})
type Message = z.infer<typeof envelope>
export class CodexRpcError extends Error {}

// One app-server per execution. Stdio keeps prompts, tool inputs and configuration out of argv.
export function openCodexServer(env: NodeJS.ProcessEnv, cwd: string, options: {imageGeneration?: boolean} = {}) {
  // A geração de imagem só liga para a peça visual (generatesImages); o resto continua desligado em toda execução.
  const disabled = ['apps','plugins','hooks','shell_tool','unified_exec','computer_use','image_generation','multi_agent','multi_agent_v2','code_mode','memories'].filter(name=>!(options.imageGeneration && name==='image_generation'))
  const child = spawn('codex',['app-server','--stdio',...disabled.flatMap((name)=>['--disable',name])],{cwd,env,stdio:['pipe','pipe','ignore']})
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let failure: Error | undefined
  child.on('error',error=>{ failure=error; child.stdout.destroy() })
  child.stdin.on('error',error=>{ failure=error; child.kill() })
  const timeout=setTimeout(()=>{failure=new Error('Codex execution timed out');child.kill('SIGKILL')}, 15*60_000)
  timeout.unref()
  let sequence=0
  const queued:Message[]=[]
  const send = (value:unknown)=>child.stdin.write(JSON.stringify(value)+'\n')
  async function read() {
    const line=await lines.next()
    if(line.done) throw failure ?? new Error('Codex app-server closed before completing the request. Check the worker login and write access to CODEX_HOME.')
    return envelope.parse(JSON.parse(line.value))
  }
  return {
    send,
    async request(method:string,params:unknown){
      const id=++sequence
      send({method,id,params})
      for (;;) {
        const msg=await read()
        if(msg.id===id && !msg.method) {
          if(msg.error) throw new CodexRpcError(`Codex ${method} failed (${msg.error.code}): ${msg.error.message}`)
          return msg.result
        }
        queued.push(msg)
      }
    },
    async next(){ return queued.shift() ?? read() },
    close(){clearTimeout(timeout);child.stdin.end();child.kill('SIGKILL')},
  }
}
