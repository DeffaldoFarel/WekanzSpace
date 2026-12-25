/**
 * Untuk bagian blok yang bukan tulisan. Kliknya harus berhenti di sana: bila
 * tidak bisa menerima fokus, browser menaruh kursornya di tulisan terdekat,
 * yang bisa berada jauh di halaman atau di tab yang tertutup.
 */
export const island = { contentEditable: false, tabIndex: -1 } as const
