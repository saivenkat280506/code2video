/**
 * A private link, /#guest=code, opens videos that are kept for the people it was sent to.
 * The code is in the part of the address that browsers do not send, and it leaves the address bar at once.
 */
const KEY = 'code2video-guest'
let code = ''
try {
  const given = /^#guest=([\w-]{16,100})$/.exec(location.hash)?.[1]
  if (given) {
    history.replaceState(history.state, '', location.pathname + location.search)
    code = given
    localStorage.setItem(KEY, given)
  } else code = localStorage.getItem(KEY) ?? ''
} catch {
  // Without storage the code lasts for this page only.
}

/** What a request to this site's own server carries. The server decides whether the code is right. */
export const guestHeaders = () => (code ? { 'x-guest-code': code } : {})
