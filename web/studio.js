/** Only on preview copies: makes a list of demos one after another and keeps each result. ?jobs=[{id,language,topic}] in the hash. */
const jobs = JSON.parse(decodeURIComponent(location.hash.slice(1) || '[]'))
const log = document.createElement('pre'); log.id = 'studio-log'; document.body.prepend(log)
const say = (x) => { log.textContent += x + '\n' }
const ready = () => new Promise((resolve) => {
  addEventListener('code2video:ready', (e) => resolve(e.detail), { once: true })
  const watch = setInterval(() => { const s = document.getElementById('status'); if (s.classList.contains('bad')) { clearInterval(watch); resolve({ error: s.textContent }) } }, 500)
})
async function keep(name, body) { const r = await fetch(`api/keep?name=${name}`, { method: 'POST', body }); if (!r.ok) throw new Error(`${name}: ${await r.text()}`) }
window.make = async (job) => {
  say(`START ${job.id}`); const began = performance.now()
  document.querySelector(`input[value="${job.language}"]`).checked = true
  document.getElementById('topic').value = job.topic
  const done = ready(); document.getElementById('form').requestSubmit()
  const { error, board, symbols, scenes, sound } = await done
  if (error) return say(`FAILED ${job.id}: ${error}`)
  delete board.ticket
  await keep(`${job.id}.json`, JSON.stringify({ board, symbols, scenes: scenes.map(({ words, length, code, log, note }) => ({ words, length, code, log, note })) }))
  await keep(`${job.id}.wav`, sound)
  say(`KEPT ${job.id} ${Math.round((performance.now() - began) / 1000)}s "${board.title}" ${board.look.style} ${scenes.map((s) => s.note).join(' | ')}`)
}
for (const job of jobs) try { await window.make(job) } catch (e) { say(`FAILED ${job.id}: ${e.message}`) }
say('ALL DONE')
// With no jobs, only check that results can be kept and read back.
if (!jobs.length) try { await keep('ping.json', '{"ping":"ଓଡ଼ିଆ"}'); say('PING ' + (await (await fetch('api/keep?name=ping.json')).text())) } catch (e) { say('PING FAILED ' + e.message) }
