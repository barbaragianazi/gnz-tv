// Mecanismo de persistência. Contrato: get(key) e set(key, value), assíncronos.
// Para trocar o LocalStorage pelo Supabase, crie outro objeto com esse contrato
// e altere apenas a linha que o escolhe em main.js.
export function createLocalStorage(prefix = 'gnztv:') {
  const memory = new Map(); // usado se o navegador bloquear o LocalStorage
  let persistent = true;
  try {
    localStorage.setItem(`${prefix}teste`, '1');
    localStorage.removeItem(`${prefix}teste`);
  } catch {
    persistent = false;
  }
  return {
    get persistent() { return persistent; },
    async get(key) {
      if (!persistent) return memory.has(key) ? JSON.parse(memory.get(key)) : null;
      try {
        return JSON.parse(localStorage.getItem(prefix + key));
      } catch {
        return null; // conteúdo corrompido: volta ao padrão em vez de travar
      }
    },
    async set(key, value) {
      const text = JSON.stringify(value);
      if (persistent) localStorage.setItem(prefix + key, text);
      else memory.set(key, text);
    },
  };
}
