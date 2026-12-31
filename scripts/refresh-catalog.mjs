import { writeFileSync } from 'node:fs'
import { nonEmptyCatalog } from '../catalog.ts'

const response = await fetch('https://dorapocket.nirvazure.cn/api/market/tools?placement=all', {
  credentials: 'omit',
  redirect: 'error',
  signal: AbortSignal.timeout(30000),
})
if (!response.ok) throw new Error('Catalog unavailable: ' + response.status)
const tools = nonEmptyCatalog(await response.json()).map((tool) => ({
  ...tool,
  description: tool.description.split('\n')[0],
}))
if (tools.some((tool) => !tool.resourceType || !tool.placement)) {
  throw new Error('Incomplete resource metadata')
}
writeFileSync(
  new URL('../assets/catalog.json', import.meta.url),
  JSON.stringify(tools, null, 2) + '\n',
)
console.log('Public tools:', tools.length)
