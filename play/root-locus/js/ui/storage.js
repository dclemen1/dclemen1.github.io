// Save storage: localStorage plus file export and import (design.md section 11).
// Every access to localStorage is wrapped; the game boots without it.

export const SAVE_KEY = 'rootlocus.save.v1';

/**
 * Reads the autosave.
 * @returns {object|null} the save, or null when there is none, it is unreadable, or storage is unavailable
 */
export function load() {
  try {
    const text = window.localStorage.getItem(SAVE_KEY);
    if (!text) return null;
    const obj = JSON.parse(text);
    return obj && obj.version === 1 ? obj : null;
  } catch (e) {
    return null;
  }
}

/**
 * Writes the autosave.
 * @param {object} obj a save object (Game.toSave())
 * @returns {boolean} whether it was stored
 */
export function store(obj) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
    return true;
  } catch (e) {
    return false;
  }
}

/** Removes the autosave (new game). */
export function clear() {
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch (e) {
    // no storage: nothing to clear
  }
}

/**
 * Downloads a save as a JSON file.
 * @param {object} obj a save object
 */
export function exportFile(obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'rootlocus-save.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Asks for a save file and validates it.
 * @returns {Promise<object|null>} the parsed save; null when the dialog is cancelled; rejects with an Error
 *   whose message says what is wrong with the file
 */
export function importFile() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('cancel', () => resolve(null));
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (!file) {
        resolve(null);
        return;
      }
      file.text().then((text) => {
        let obj;
        try {
          obj = JSON.parse(text);
        } catch (e) {
          throw new Error('that file is not valid JSON');
        }
        if (!obj || typeof obj !== 'object' || obj.version !== 1) {
          throw new Error('that file is not a Root Locus save (version 1)');
        }
        resolve(obj);
      }).catch(reject);
    });
    input.click();
  });
}
