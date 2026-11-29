import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Server tests run in the node environment, where there is no DOM.
if (typeof window !== 'undefined') {
  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  // jsdom does not implement scrolling APIs.
  Element.prototype.scrollIntoView = function () {}
  window.scrollTo = () => {}
}
