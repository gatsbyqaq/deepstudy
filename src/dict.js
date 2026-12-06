let payload = null;
let pending = null;

export function loadDict() {
  if (payload) return Promise.resolve(payload);
  if (!pending) {
    pending = fetch(`${import.meta.env.BASE_URL}dict.json`)
      .then((response) => {
        if (!response.ok) throw new Error("dict " + response.status);
        return response.json();
      })
      .then((data) => {
        payload = data;
        return data;
      });
  }
  return pending;
}

export function dictionary() {
  return payload;
}
