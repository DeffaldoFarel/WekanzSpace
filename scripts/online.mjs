// Alamat BaseForge online dan ID proyeknya, ditulis oleh `npm run connect`.

import fs from "node:fs"
import path from "node:path"
import { parseEnv } from "node:util"

const file = path.resolve(import.meta.dirname, "../.env.online.local")

export function readOnline() {
  if (!fs.existsSync(file)) return null
  const { BASEFORGE_URL, BASEFORGE_PROJECT } = parseEnv(
    fs.readFileSync(file, "utf8")
  )
  return BASEFORGE_URL && BASEFORGE_PROJECT
    ? { url: BASEFORGE_URL, project: BASEFORGE_PROJECT }
    : null
}

export const writeOnline = ({ url, project }) =>
  fs.writeFileSync(file, `BASEFORGE_URL=${url}\nBASEFORGE_PROJECT=${project}\n`)
