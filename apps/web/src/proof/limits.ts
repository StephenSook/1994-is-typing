// Bound the read before allocating a buffer. Small fields also cost memory per cell.
export const maxBytes = 1024 ** 2;
export const storageTable = 'cp860';
export const maxCells = 50_000;
export const smaller = 'Please choose smaller DBF files.';
export const wrongFile = 'Choose two complete DBF files with the same layout and no separate memo file.';
