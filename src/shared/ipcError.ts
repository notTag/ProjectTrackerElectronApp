// Electron prefixes errors thrown in main with "Error invoking remote method '<channel>': Error: ".
export const ipcErrorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
