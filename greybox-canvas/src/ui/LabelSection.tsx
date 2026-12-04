import { allRooms, commonLabel } from '../model/labels'
import type { LabelDef, Shape } from '../model/types'
import { useLayoutStore } from '../state/layoutStore'

const NO_LABELS: LabelDef[] = []

/**
 * The Labels part of the side panel: a chip for each label every selected shape wears, each
 * with a remove button, and the button that opens the Labels pop-out.
 */
export function LabelSection({ shapes }: { shapes: Shape[] }) {
  const labels = useLayoutStore((s) => s.doc.labels) ?? NO_LABELS
  const ids = shapes.map((sh) => sh.id)
  const rooms = allRooms(shapes)
  const labelId = commonLabel(shapes)
  const label = labelId === null ? undefined : labels.find((l) => l.id === labelId)
  const store = () => useLayoutStore.getState()

  return (
    <section className="label-section">
      <div className="label-head">
        <h2>Labels</h2>
        <button type="button" className="label-open" onClick={() => store().openLabelMenu()}>
          Labels <kbd>L</kbd>
        </button>
      </div>
      <div className="chips">
        {rooms && (
          <span className="chip">
            Room
            <button type="button" aria-label="Remove Room" onClick={() => store().setRoom(ids, false)}>
              ×
            </button>
          </span>
        )}
        {label && (
          <span className="chip">
            {label.name}
            <button
              type="button"
              aria-label={`Remove label ${label.name}`}
              onClick={() => store().assignLabel(ids, null)}
            >
              ×
            </button>
          </span>
        )}
        {!rooms && !label && <span className="dim">None</span>}
      </div>
    </section>
  )
}
