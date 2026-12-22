export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export async function apiFetch(path, options = {}) {
  const { body, headers, ...rest } = options
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...rest,
  })

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 423) {
      window.dispatchEvent(new Event('vertexia-license-locked'))
    }
    const err = data?.error || data || {}
    throw new ApiError(
      res.status,
      err.code || 'REQUEST_FAILED',
      err.message || `Request failed (${res.status})`,
      err.details
    )
  }
  return data
}
