import { config } from '../config.js';
import { createLocalStorage } from './local.js';
import { createAzureStorage } from './azure.js';

// Switch provider via STORAGE_PROVIDER=local|azure
export let storage;

export async function initStorage() {
  storage = config.storageProvider === 'azure'
    ? await createAzureStorage(config.azureBlob)
    : createLocalStorage({ dir: config.local.uploadDir });
  return storage;
}
