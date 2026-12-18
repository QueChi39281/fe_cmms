import { apiRequest } from './client.js'

export const askAiAssistant = (payload) => apiRequest('/ai/ask', {
  method: 'POST',
  body: JSON.stringify(payload),
})

export const getAiConversations = (params = '') => apiRequest(`/ai/conversations${params}`)
export const getAiConversationById = (id) => apiRequest(`/ai/conversations/${encodeURIComponent(id)}`)
