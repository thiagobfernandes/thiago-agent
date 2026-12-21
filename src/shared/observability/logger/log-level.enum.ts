export enum LogLevelEnum {
  VERBOSE = 'verbose',
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error',
  FATAL = 'fatal',
}

export const LOG_LEVEL_PRIORITY: Record<LogLevelEnum, number> = {
  [LogLevelEnum.VERBOSE]: 0,
  [LogLevelEnum.DEBUG]: 1,
  [LogLevelEnum.INFO]: 2,
  [LogLevelEnum.WARN]: 3,
  [LogLevelEnum.ERROR]: 4,
  [LogLevelEnum.FATAL]: 5,
}
