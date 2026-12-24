import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { PaletteIcon } from "lucide-react"
import { layoutOf, type PageLayout } from "@/lib/page-layout"
import type { Page } from "@/lib/page-tree"
import { updatePage } from "@/lib/pages"

const WIDTHS = { "": "Biasa", wide: "Lebar", full: "Penuh" }
const FONTS = { "": "Bawaan", serif: "Serif", mono: "Mono" }

/** Lebar, huruf, dan kerangka judul satu halaman. */
export function PageViewMenu({ page }: { page: Page }) {
  const layout = layoutOf(page)
  const change = (patch: Partial<PageLayout>) =>
    // Isian undefined berarti kembali ke bawaan, dan hilang saat disimpan.
    void updatePage(page.id, { layout: { ...layout, ...patch } })

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <PaletteIcon /> Tampilan
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-44">
        <DropdownMenuRadioGroup
          value={layout.width ?? ""}
          onValueChange={(width: PageLayout["width"] | "") =>
            change({ width: width || undefined })
          }
        >
          <DropdownMenuLabel>Lebar halaman</DropdownMenuLabel>
          {Object.entries(WIDTHS).map(([value, label]) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup
          value={layout.font ?? ""}
          onValueChange={(font: PageLayout["font"] | "") =>
            change({ font: font || undefined })
          }
        >
          <DropdownMenuLabel>Huruf</DropdownMenuLabel>
          {Object.entries(FONTS).map(([value, label]) => (
            <DropdownMenuRadioItem
              key={value}
              value={value}
              data-font={value}
              className="page-font"
            >
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuCheckboxItem
            checked={layout.small ?? false}
            onCheckedChange={(small) => change({ small: small || undefined })}
          >
            Teks kecil
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem
            checked={!layout.hideOutline}
            onCheckedChange={(shown) =>
              change({ hideOutline: shown ? undefined : true })
            }
          >
            Kerangka di samping
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
