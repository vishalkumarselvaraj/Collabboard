export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error ?? 'Something went wrong. Try again.');
    this.status = status;
    this.data = data;
  }
}

async function request(method, path, data) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: data ? { 'Content-Type': 'application/json' } : undefined,
      body: data ? JSON.stringify(data) : undefined,
    });
  } catch {
    throw new ApiError(0, { error: "Can't reach the server. Check your connection and try again." });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, body);
  return body;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, data) => request('POST', path, data),
  put: (path, data) => request('PUT', path, data),
  patch: (path, data) => request('PATCH', path, data),
  del: (path) => request('DELETE', path),
};
