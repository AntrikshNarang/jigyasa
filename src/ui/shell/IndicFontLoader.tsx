'use client'

import { useEffect } from 'react'
import { getContentLanguage, type ContentLanguage } from '../../learning/contracts/languages'

const loadedFamilies = new Set<string>()

/**
 * Lazily injects a single Google Fonts stylesheet ONLY when rendering content in a non-Latin
 * Indian script whose font isn't already self-hosted (Bengali, Gujarati, Kannada, Malayalam,
 * Odia, Punjabi, Tamil, Telugu). Zero network requests for English, Hindi, Marathi, or Hinglish.
 */
export function IndicFontLoader({ language }: { language?: ContentLanguage | null }) {
  useEffect(() => {
    const meta = getContentLanguage(language)
    if (!meta.googleFontFamily) return
    if (loadedFamilies.has(meta.googleFontFamily)) return
    const id = `jigyasa-font-${meta.code}`
    if (document.getElementById(id)) {
      loadedFamilies.add(meta.googleFontFamily)
      return
    }
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = `https://fonts.googleapis.com/css2?family=${meta.googleFontFamily}&display=swap`
    document.head.appendChild(link)
    loadedFamilies.add(meta.googleFontFamily)
  }, [language])

  return null
}
