import { Worker } from "worker_threads";
import path from "path";
import os from "os";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CSVProcessor {
    constructor() {
        this.numWorkers = Math.max(1, os.cpus().length - 1);
        console.log(`CSVProcessor initialized with workers: ${this.numWorkers}`);
    }

    splitCSV(filePath) {
        console.log("=== STARTING PROCESS FILE ===");

        const fileData = fs.readFileSync(filePath, "utf8");
        const lines = fileData.split(/\r?\n/);
        console.log("Total lines in file:", lines.length);

        // More robust filtering for data rows
        const dataRows = lines.slice(3) // Skip header rows
            .filter(row => {
                const trimmed = row.trim();
                // Skip empty rows and rows that are mostly commas (empty CSV rows)
                return trimmed &&
                    !trimmed.startsWith(',,,') &&
                    trimmed.split(',').filter(col => col.trim()).length >= 3; // At least 3 non-empty columns
            });

        console.log("Valid data rows after filtering:", dataRows.length);
        console.log("Rows skipped during filtering:", lines.length - 3 - dataRows.length);

        const workersCount = this.numWorkers;
        const chunkSize = Math.ceil(dataRows.length / workersCount);

        const chunks = [];
        for (let i = 0; i < dataRows.length; i += chunkSize) {
            chunks.push(dataRows.slice(i, i + chunkSize));
        }

        console.log(`Split ${dataRows.length} rows into ${chunks.length} chunks`);
        return { header: lines[0], chunks };
    }

    async processFile(filePath) {
        const { chunks } = this.splitCSV(filePath);
        const workerPath = path.resolve(__dirname, "../workers/products-csv-worker.js");

        console.log("Worker path:", workerPath);

        if (!fs.existsSync(workerPath)) {
            throw new Error(`❌ Worker file not found at path: ${workerPath}`);
        }

        const promises = chunks.map((chunk, index) => {
            return new Promise((resolve, reject) => {
                const worker = new Worker(workerPath, {
                    workerData: {
                        chunk,
                        chunkIndex: index,
                        totalChunks: chunks.length
                    },
                });
                
                let settled = false;
                let messageReceived = false;

                // Set a timeout for worker completion (e.g., 5 minutes per chunk)
                const timeout = setTimeout(() => {
                    if (!settled) {
                        console.error(`Worker ${index} timed out after 5 minutes`);
                        settled = true;
                        worker.terminate();
                        reject(new Error(`Worker ${index} timed out`));
                    }
                }, 5 * 60 * 1000); // 5 minutes

                worker.once("message", (msg) => {
                    messageReceived = true;
                    clearTimeout(timeout);
                    
                    if (!settled) {
                        settled = true;
                        console.log(`Worker ${index} completed successfully`);
                        
                        // Give worker a moment to cleanup, then terminate
                        setTimeout(() => {
                            worker.terminate();
                        }, 100);
                        
                        resolve(msg);
                    }
                });

                worker.once("error", (err) => {
                    clearTimeout(timeout);
                    
                    if (!settled) {
                        settled = true;
                        console.error(`Worker ${index} error:`, err.message);
                        worker.terminate();
                        reject(err);
                    }
                });

                worker.once("exit", (code) => {
                    clearTimeout(timeout);
                    
                    if (!settled) {
                        settled = true;
                        
                        if (code !== 0) {
                            console.error(`Worker ${index} exited with code ${code}`);
                            reject(new Error(`Worker ${index} exited with code ${code}`));
                        } else if (!messageReceived) {
                            console.error(`Worker ${index} exited without sending results`);
                            reject(new Error(`Worker ${index} exited without sending results`));
                        } else {
                            // This shouldn't happen but handle it gracefully
                            resolve({
                                chunkIndex: index,
                                processed: 0,
                                created: 0,
                                updated: 0,
                                skipped: 0,
                                errors: 0,
                                errorDetails: []
                            });
                        }
                    }
                });
            });
        });

        // Wait for all workers to complete
        const settledResults = await Promise.allSettled(promises);

        // Process results and errors separately
        const results = [];
        const errors = [];

        settledResults.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                results.push(result.value);
            } else {
                console.error(`Worker ${index} failed:`, result.reason.message);
                errors.push({
                    chunk: index,
                    error: result.reason.message,
                    sku: 'N/A',
                    row: 'N/A'
                });
            }
        });

        // Calculate totals
        const totals = {
            totalProcessed: 0,
            totalCreated: 0,
            totalUpdated: 0,
            totalSkipped: 0,
            totalErrors: 0,
            chunksProcessed: results.length,
            chunksTotal: chunks.length,
            errors: errors
        };

        results.forEach(result => {
            totals.totalProcessed += result.processed || 0;
            totals.totalCreated += result.created || 0;
            totals.totalUpdated += result.updated || 0;
            totals.totalSkipped += result.skipped || 0;
            totals.totalErrors += result.errors || 0;
            
            // Collect error details from each chunk
            if (result.errorDetails && result.errorDetails.length > 0) {
                result.errorDetails.forEach(err => {
                    errors.push({
                        chunk: result.chunkIndex,
                        row: err.row,
                        sku: err.sku,
                        error: err.error
                    });
                });
            }
        });

        console.log("=== IMPORT SUMMARY ===");
        console.log(`Chunks processed: ${totals.chunksProcessed}/${totals.chunksTotal}`);
        console.log(`Total rows processed: ${totals.totalProcessed}`);
        console.log(`Products created: ${totals.totalCreated}`);
        console.log(`Products updated: ${totals.totalUpdated}`);
        console.log(`Rows skipped: ${totals.totalSkipped}`);
        console.log(`Errors: ${totals.totalErrors}`);

        return totals;
    }
}

export default CSVProcessor;