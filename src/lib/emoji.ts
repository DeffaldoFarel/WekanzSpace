/** Emoji yang sering dipakai, dengan kata kunci bahasa Inggris. */
const COMMON = `
📓 journal notebook diary
📔 diary journal
📒 ledger notebook
📕 book
📗 book
📘 book
📙 book
📚 books study library
📖 read book reading
📝 memo note write
✏️ pencil write
📌 pin pushpin important
📍 location place pin
📎 paperclip attachment
🔖 bookmark
🗂️ folder archive files
📁 folder
📂 folder open
🗃️ box archive
📅 calendar date schedule
🗓️ calendar planner week
📊 chart report data
📈 chart up growth profit
📉 chart down loss
📋 clipboard tasks list
✅ done check complete
☑️ check task
❌ cross cancel wrong
⚠️ warning alert
❗ important exclamation
❓ question ask
💡 idea light bulb
🔥 fire hot
⭐ star favorite
🌟 star glowing
✨ sparkles new
🎯 target goal
🚀 rocket launch project
🏆 trophy winner
🎉 party celebrate
🎁 gift present
🔔 bell reminder
⏰ alarm clock time
⏳ hourglass waiting
🕐 clock time
🔒 lock secret secure
🔑 key password
🔗 link
🔍 search magnifier
⚙️ settings gear
🛠️ tools repair
🔧 wrench
🧰 toolbox tools
💻 laptop computer work
🖥️ desktop computer screen
📱 phone mobile
📞 telephone call
✉️ mail email
💬 chat message meeting
🤝 handshake deal agreement
👥 team people
👤 person profile
👪 family
👶 baby child
🏠 home house
🏢 office building
🏫 school campus
🏥 hospital health
🏦 bank money
🛒 shopping cart
🛍️ shopping bags
💰 money bag finance
💵 money cash
💳 credit card payment
🧾 receipt bill
💼 briefcase work business
🎓 graduation study
🧠 brain mind learning
🧪 experiment science
🎨 art design color
📷 camera photo
🎬 movie film video
🎵 music song
🎮 game gaming
⚽ soccer ball sport
🏃 run running sport
🚴 bike cycling
💪 muscle strong exercise
🧘 meditation yoga
❤️ heart love health
💊 medicine pill
🍽️ meal food recipe
🍳 cooking recipe
🍜 noodles food
🍚 rice food
☕ coffee
🍎 apple fruit
🌱 plant seedling garden
🌳 tree
🌸 flower blossom
🌊 wave ocean sea
⛰️ mountain
🏖️ beach holiday
☀️ sun sunny
🌙 moon night
🌧️ rain
🌈 rainbow
🌍 world earth globe
✈️ airplane travel holiday
🚗 car
🏍️ motorcycle
🚆 train
🧳 luggage travel
🗺️ map
🕌 mosque worship
🕋 kaaba hajj umrah
🙏 pray thanks
🐱 cat
🐶 dog
😀 smile happy
😂 laugh joy
😊 smile blush
😍 love heart eyes
🤔 thinking
😴 sleep
😢 sad cry
😡 angry
👍 thumbs up good
👋 wave hello
`

export type Emoji = { emoji: string; words: string }
export type EmojiGroup = { label: string; emojis: Emoji[] }

const common: Emoji[] = COMMON.trim()
  .split("\n")
  .map((line) => {
    const [emoji, ...words] = line.split(" ")
    return { emoji, words: words.join(" ") }
  })

const labels: Record<number, string> = {
  0: "Smileys & emotion",
  1: "People",
  3: "Animals & nature",
  4: "Food & drink",
  5: "Travel & places",
  6: "Activities",
  7: "Objects",
  8: "Symbols",
  9: "Flags",
}

let groups: Promise<EmojiGroup[]> | undefined

/** Semua emoji. Datanya sudah ada di aplikasi, jadi tidak diambil dari luar. */
export const loadEmojis = () =>
  (groups ??= import("@blocknote/core/emoji-data")
    .then(async ({ loadFrimousseData }) => {
      const { categories, emojis } = await loadFrimousseData("en")
      return [
        { label: "Frequently used", emojis: common },
        ...categories.map(({ index, label }) => ({
          label: labels[index] ?? label,
          emojis: emojis
            .filter((e) => e.category === index)
            .map((e) => ({
              emoji: e.emoji,
              words: `${e.label} ${e.tags.join(" ")}`.toLowerCase(),
            })),
        })),
      ]
    })
    .catch((error) => {
      groups = undefined
      throw error
    }))

/** Emoji yang semua kata pencariannya cocok, masing-masing sekali. */
export function searchEmojis(groups: EmojiGroup[], query: string): Emoji[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  const seen = new Set<string>()
  return groups
    .flatMap((group) => group.emojis)
    .filter(({ emoji, words }) => {
      const key = emoji.replaceAll("\ufe0f", "")
      const match =
        emoji === query.trim() ||
        terms.every((term) =>
          words.split(" ").some((word) => word.startsWith(term))
        )
      if (!match || seen.has(key)) return false
      seen.add(key)
      return true
    })
}
