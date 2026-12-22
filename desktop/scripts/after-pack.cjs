const fs = require('node:fs')
const path = require('node:path')

exports.default = async function afterPack(context) {
  const srcNodeModules = path.join(context.packager.projectDir, 'build-stage', 'server', 'node_modules')
  const destNodeModules = path.join(context.appOutDir, 'resources', 'server', 'node_modules')

  if (!fs.existsSync(srcNodeModules)) {
    throw new Error(`Missing staged server node_modules at ${srcNodeModules}`)
  }

  console.log(`  • copying staged server node_modules -> ${destNodeModules}`)
  fs.cpSync(srcNodeModules, destNodeModules, { recursive: true, force: true })
}
