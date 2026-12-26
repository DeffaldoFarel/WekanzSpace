import {
  CircleIcon,
  CoffeeIcon,
  FlameIcon,
  HeartIcon,
  SmileIcon,
  StarIcon,
  ThumbsUpIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"
import type { RatingIcon } from "@/lib/number-format"

const amber = { on: "text-amber-500", hover: "hover:text-amber-500/70" }
const red = { on: "text-red-500", hover: "hover:text-red-500/70" }
const blue = { on: "text-blue-500", hover: "hover:text-blue-500/70" }

export const ratingIcons: Record<
  RatingIcon,
  {
    label: string
    icon: LucideIcon
    on: string
    hover: string
    /** Garis di dalamnya hilang bila gambarnya diisi penuh. */
    line?: boolean
  }
> = {
  star: { label: "Star", icon: StarIcon, ...amber },
  heart: { label: "Heart", icon: HeartIcon, ...red },
  circle: { label: "Circle", icon: CircleIcon, ...blue },
  fire: { label: "Fire", icon: FlameIcon, ...red },
  like: { label: "Thumbs up", icon: ThumbsUpIcon, ...blue },
  smile: { label: "Smile", icon: SmileIcon, ...amber, line: true },
  bolt: { label: "Bolt", icon: ZapIcon, ...amber },
  coffee: { label: "Coffee", icon: CoffeeIcon, ...amber, line: true },
}
