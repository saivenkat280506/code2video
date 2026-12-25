/** Animated gradient arch for the running Chat status. */
import css from './ChatView.module.css'

/**
 * Render the decorative running icon; CSS owns its animation and the reduced-motion rest state.
 * @returns the arch mark.
 */
export function RunningWhaleTail() {
  return (
    <span className={css.runningIcon} aria-hidden="true">
      <span className={css.runningArch} />
    </span>
  )
}
