import { apiRequest } from './client.js'

export const askAiAssistant = (payload) => apiRequest('/ai/ask', {
  method: 'POST',
  body: JSON.stringify(payload),
})

export const getAiConversationById = (id) => apiRequest(`/ai/conversations/${encodeURIComponent(id)}`)
