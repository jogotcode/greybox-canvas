import { useRef } from 'react'
import { parseLayout, serializeLayout } from '../model/layoutFile'
import { useLayoutStore } from '../state/layoutStore'

const EXPORT_NAME = 'greybox-layout.json'

/** New, Export and Import for the single layout held in the browser. */
export function FileMenu() {
  const fileInput = useRef<HTMLInputElement>(null)
  const store = () => useLayoutStore.getState()

  const onNew = () => {
    if (store().doc.shapes.length > 0 && !window.confirm('Clear the current layout?')) return
    store().newDocument()
  }

  const onExport = () => {
    const blob = new Blob([serializeLayout(store().doc)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = EXPORT_NAME
    link.click()
    // Give the browser a moment to start the download before the link is released.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const onFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Clear the box so picking the same file again still fires a change.
    e.target.value = ''
    if (!file) return
    let text: string
    try {
      text = await file.text()
    } catch {
      store().showMessage('Could not import: the file could not be read')
      return
    }
    const result = parseLayout(text)
    if (!result.ok) {
      store().showMessage(`Could not import: ${result.error}`)
      return
    }
    if (store().doc.shapes.length > 0 && !window.confirm('Replace the current layout?')) return
    store().loadDocument(result.doc)
  }

  return (
    <>
      <button type="button" onClick={onNew}>
        New
      </button>
      <button type="button" onClick={() => fileInput.current?.click()}>
        Import
      </button>
      <button type="button" onClick={onExport}>
        Export
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={onFilePicked}
      />
    </>
  )
}
