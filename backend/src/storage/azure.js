// Azure Blob Storage adapter (private container; files are streamed through the API).
export async function createAzureStorage(cfg) {
  const { BlobServiceClient } = await import('@azure/storage-blob');

  let service;
  if (cfg.connectionString) {
    service = BlobServiceClient.fromConnectionString(cfg.connectionString);
  } else if (cfg.accountName) {
    // Managed Identity / az login (needs role "Storage Blob Data Contributor")
    const { DefaultAzureCredential } = await import('@azure/identity');
    service = new BlobServiceClient(`https://${cfg.accountName}.blob.core.windows.net`, new DefaultAzureCredential());
  } else {
    throw new Error('Azure Blob: set AZURE_STORAGE_CONNECTION_STRING or AZURE_STORAGE_ACCOUNT');
  }
  const container = service.getContainerClient(cfg.container);
  await container.createIfNotExists(); // private by default

  return {
    provider: 'azure',
    label: `Azure Blob (${cfg.container})`,
    async put(key, buffer, contentType) {
      await container.getBlockBlobClient(key).uploadData(buffer, {
        blobHTTPHeaders: { blobContentType: contentType },
      });
    },
    async get(key) {
      const blob = container.getBlobClient(key);
      if (!(await blob.exists())) return null;
      const dl = await blob.download();
      return { stream: dl.readableStreamBody, contentType: dl.contentType || 'application/octet-stream', size: dl.contentLength };
    },
    async remove(key) {
      await container.getBlobClient(key).deleteIfExists();
    },
    async ping() {
      await container.getProperties();
    },
  };
}
