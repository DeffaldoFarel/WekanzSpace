import { device } from "./device"
import { safeName } from "./export-files"

// Grafik digambar ulang ke kanvas dari yang tampil di layar: latar, tulisan,
// dan bentuk SVG-nya. Dengan begitu huruf dan warnanya selalu sama.

const SCALE = 2
const PADDING = 20

/** Simpan isi `element` sebagai PNG. Mengembalikan nama filenya. */
export async function saveImage(title: string, element: HTMLElement) {
  await document.fonts.ready
  const box = element.getBoundingClientRect()
  const canvas = document.createElement("canvas")
  canvas.width = Math.ceil((box.width + PADDING * 2) * SCALE)
  canvas.height = Math.ceil((box.height + PADDING * 2) * SCALE)
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser can’t make an image.")
  context.fillStyle = getComputedStyle(document.body).backgroundColor
  context.fillRect(0, 0, canvas.width, canvas.height)
  const origin = new DOMMatrix()
    .scale(SCALE)
    .translate(PADDING - box.left, PADDING - box.top)
  // Yang ber-z-index digambar terakhir, seperti di layar.
  const raised: (() => void)[] = []
  paint(context, element, origin, 1, raised)
  while (raised.length > 0) raised.shift()!()
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, "image/png")
  )
  if (!blob) throw new Error("The image couldn’t be made.")
  const name = `${safeName(title)}.png`
  device.saveFile(name, blob)
  return name
}

function paint(
  context: CanvasRenderingContext2D,
  element: Element,
  origin: DOMMatrix,
  above: number,
  raised: (() => void)[],
  lifted = false
) {
  const style = getComputedStyle(element)
  const alpha = above * Number(style.opacity)
  if (
    element.hasAttribute("data-no-image") ||
    style.display === "none" ||
    style.visibility === "hidden" ||
    alpha === 0
  ) {
    return
  }
  if (!lifted && Number(style.zIndex) > 0) {
    raised.push(() => paint(context, element, origin, above, raised, true))
    return
  }
  context.globalAlpha = alpha
  context.setTransform(origin)
  if (element instanceof SVGTextElement) {
    const box = element.getBoundingClientRect()
    context.fillStyle = style.fill
    // Tulisan dengan tepi sewarna latarnya, supaya garis tidak mencoretnya.
    const edge = style.stroke === "none" ? 0 : parseFloat(style.strokeWidth)
    if (edge > 0) {
      context.strokeStyle = style.stroke
      context.lineWidth = edge
      context.lineJoin = "round"
    }
    write(context, element.textContent ?? "", box, style, 0, edge > 0)
    return
  }
  if (element instanceof SVGGeometryElement) {
    drawShape(context, element, style, origin)
    return
  }
  if (element instanceof HTMLElement) drawBox(context, element, style)
  for (const child of element.childNodes) {
    if (child instanceof Element) paint(context, child, origin, alpha, raised)
    else if (child instanceof Text) {
      context.globalAlpha = alpha
      context.setTransform(origin)
      context.fillStyle = style.color
      writeLines(context, child, element, style)
    }
  }
}

function drawBox(
  context: CanvasRenderingContext2D,
  element: HTMLElement,
  style: CSSStyleDeclaration
) {
  const { left, top, width, height } = element.getBoundingClientRect()
  context.fillStyle = style.backgroundColor
  context.beginPath()
  context.roundRect(
    left,
    top,
    width,
    height,
    [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].map((radius) => parseFloat(radius) || 0)
  )
  context.fill()
  // Garis target di batang mendatar.
  const line = parseFloat(style.borderLeftWidth)
  if (line > 0) {
    context.strokeStyle = style.borderLeftColor
    context.lineWidth = line
    context.setLineDash(style.borderLeftStyle === "dashed" ? [4, 3] : [])
    context.beginPath()
    context.moveTo(left + line / 2, top)
    context.lineTo(left + line / 2, top + height)
    context.stroke()
  }
}

function drawShape(
  context: CanvasRenderingContext2D,
  shape: SVGGeometryElement,
  style: CSSStyleDeclaration,
  origin: DOMMatrix
) {
  const matrix = shape.getScreenCTM()
  if (!matrix) return
  context.setTransform(origin.multiply(DOMMatrix.fromMatrix(matrix)))
  const path = pathOf(shape)
  const alpha = context.globalAlpha
  if (style.fill !== "none") {
    context.globalAlpha = alpha * Number(style.fillOpacity)
    context.fillStyle = style.fill
    context.fill(path)
  }
  if (style.stroke !== "none") {
    context.globalAlpha = alpha
    context.strokeStyle = style.stroke
    context.lineWidth = parseFloat(style.strokeWidth)
    context.lineCap = style.strokeLinecap as CanvasLineCap
    context.lineJoin = style.strokeLinejoin as CanvasLineJoin
    context.setLineDash(
      style.strokeDasharray === "none"
        ? []
        : style.strokeDasharray.split(",").map(parseFloat)
    )
    context.lineDashOffset = parseFloat(style.strokeDashoffset)
    context.stroke(path)
  }
  context.setLineDash([])
}

function pathOf(shape: SVGGeometryElement): Path2D {
  if (shape instanceof SVGPathElement) {
    return new Path2D(shape.getAttribute("d") ?? "")
  }
  const path = new Path2D()
  if (shape instanceof SVGCircleElement) {
    const { cx, cy, r } = shape
    path.arc(
      cx.baseVal.value,
      cy.baseVal.value,
      r.baseVal.value,
      0,
      Math.PI * 2
    )
  } else if (shape instanceof SVGLineElement) {
    const { x1, y1, x2, y2 } = shape
    path.moveTo(x1.baseVal.value, y1.baseVal.value)
    path.lineTo(x2.baseVal.value, y2.baseVal.value)
  }
  return path
}

/** Tulisan yang turun baris ditulis per baris, seperti yang tampil. */
function writeLines(
  context: CanvasRenderingContext2D,
  node: Text,
  parent: Element,
  style: CSSStyleDeclaration
) {
  const text = node.data
  if (!text.trim()) return
  const range = document.createRange()
  const lines: { text: string; box: DOMRect }[] = []
  for (let at = 0; at < text.length; at++) {
    range.setStart(node, at)
    range.setEnd(node, at + 1)
    const box = range.getBoundingClientRect()
    if (box.width === 0) continue
    const line = lines.at(-1)
    if (line && Math.abs(line.box.top - box.top) < 2) line.text += text[at]
    else lines.push({ text: text[at], box })
  }
  const cut =
    style.textOverflow === "ellipsis" && parent.scrollWidth > parent.clientWidth
  for (const line of lines) {
    write(context, line.text, line.box, style, cut ? parent.clientWidth : 0)
  }
}

/** `room` adalah lebar yang tersedia; 0 berarti tidak dipotong. */
function write(
  context: CanvasRenderingContext2D,
  text: string,
  box: DOMRect,
  style: CSSStyleDeclaration,
  room = 0,
  outlined = false
) {
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  let shown = text
  if (room > 0 && context.measureText(text).width > room) {
    while (shown && context.measureText(`${shown}…`).width > room) {
      shown = shown.slice(0, -1)
    }
    shown = `${shown.trimEnd()}…`
  }
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } =
    context.measureText(shown)
  const y = box.top + (box.height - up - down) / 2 + up
  if (outlined) context.strokeText(shown, box.left, y)
  context.fillText(shown, box.left, y)
}
