/**
 * Calls `late` after `ms`, but counts only while the page is seen. A browser draws nothing in a tab that is out of sight,
 * so a scene cannot answer there, and that is not its fault. Back in sight it gets the whole time again.
 * Answers what ends the waiting.
 */
export function patience(ms, late, page = document) {
  let timer
  const begin = () => {
    clearTimeout(timer)
    if (!page.hidden) timer = setTimeout(late, ms)
  }
  page.addEventListener('visibilitychange', begin)
  begin()
  return () => {
    clearTimeout(timer)
    page.removeEventListener('visibilitychange', begin)
  }
}
