import { useCallback, useEffect, useRef, useState } from 'react'

function speechRecognition() {
  return window.SpeechRecognition || window.webkitSpeechRecognition
}

export default function useTrialDictation({ visible, input, setInput, maxLength }) {
  const recognitionRef = useRef(null)
  const [available, setAvailable] = useState(false)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState('')

  const stop = useCallback(() => {
    const recognition = recognitionRef.current
    recognitionRef.current = null
    recognition?.abort()
    setListening(false)
    setError('')
  }, [])

  useEffect(() => {
    setAvailable(Boolean(speechRecognition()))
    if (!visible) stop()
    return () => {
      const recognition = recognitionRef.current
      recognitionRef.current = null
      recognition?.abort()
    }
  }, [visible, stop])

  function toggle() {
    if (listening) return stop()
    const Recognition = speechRecognition()
    if (!Recognition) return
    setError('')
    try {
      const recognition = new Recognition()
      recognitionRef.current = recognition
      recognition.lang = 'en-CA'
      recognition.interimResults = true
      recognition.continuous = true
      recognition.onresult = (event) => {
        // Ignore late results after minimize, stop or a new patient.
        if (recognitionRef.current !== recognition) return
        const speech = Array.from(event.results, (row) => row[0]?.transcript).join(' ')
        setInput(`${input} ${speech}`.replace(/\s+/g, ' ').trim().slice(0, maxLength))
      }
      recognition.onerror = () => {
        if (recognitionRef.current !== recognition) return
        stop()
        setError('Voice input is unavailable. Check microphone access or type your message.')
      }
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return
        recognitionRef.current = null
        setListening(false)
      }
      recognition.start()
      setListening(true)
    } catch {
      recognitionRef.current = null
      setError('Voice input is unavailable. Please type your message.')
    }
  }

  return { available, listening, error, toggle, stop }
}
