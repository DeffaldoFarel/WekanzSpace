import { defaultProps } from "@blocknote/core"
import { createReactBlockSpec } from "@blocknote/react"
import { EmojiPicker } from "@/components/emoji-picker"
import { CALLOUT } from "@/lib/blocks"
import { useEditable } from "./use-editable"

const DEFAULT_ICON = "💡"

/** Kotak sorotan. Blok di dalamnya ikut berada di dalam kotak. */
export const callout = createReactBlockSpec(
  {
    type: CALLOUT,
    propSchema: {
      icon: { default: DEFAULT_ICON },
      backgroundColor: defaultProps.backgroundColor,
      textColor: defaultProps.textColor,
    },
    content: "inline",
  },
  {
    render: ({ contentRef }) => <div ref={contentRef} className="w-full" />,
    renderFrame: function CalloutFrame({ block, editor, slotRef }) {
      const editable = useEditable(editor)
      const icon = block.props.icon || DEFAULT_ICON
      return (
        <div
          className="callout"
          data-background-color={block.props.backgroundColor}
        >
          <div contentEditable={false} className="callout-icon">
            {editable ? (
              <EmojiPicker
                trigger={
                  <button
                    type="button"
                    aria-label={`Change callout icon ${icon}`}
                    data-tip="Change icon"
                    className="outline-none hover:bg-foreground/10 focus-visible:ring-1 focus-visible:ring-ring"
                  />
                }
                onSelect={(next) =>
                  editor.updateBlock(block, { props: { icon: next } })
                }
              >
                {icon}
              </EmojiPicker>
            ) : (
              icon
            )}
          </div>
          <div ref={slotRef} className="callout-body" />
        </div>
      )
    },
    toExternalHTML: ({ block, contentRef }) => (
      <blockquote>
        {block.props.icon} <span ref={contentRef} />
      </blockquote>
    ),
    // Enter melanjutkan di dalam kotak; Enter di baris kosong terakhir keluar.
    experimental_keyboard: {
      enter: "into-children",
      emptyEnterResets: true,
      emptyChildEnter: "exit-at-end",
    },
  }
)
