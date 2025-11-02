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

        const results = [];
        const errors = [];
        
        const promises = chunks.map((chunk, index) => {
            return new Promise((resolve, reject) => {
                const worker = new Worker(workerPath, {
                    workerData: { 
                        chunk, 
                        chunkIndex: index,
                        totalChunks: chunks.length 
                    },
                });

                worker.on("message", (msg) => {
                    console.log(`Worker ${index} finished: ${msg.processed} processed, ${msg.created} created, ${msg.updated} updated, ${msg.errors} errors`);
                    results.push(msg);
                    
                    // Collect errors
                    if (msg.errorDetails && msg.errorDetails.length > 0) {
                        errors.push(...msg.errorDetails.map(err => ({
                            ...err,
                            chunk: index
                        })));
                    }
                    
                    resolve(msg);
                });

                worker.on("error", (err) => {
                    console.error(`Worker ${index} error:`, err);
                    errors.push({
                        chunk: index,
                        error: err.message,
                        type: 'worker_error'
                    });
                    reject(err);
                });

                worker.on("exit", (code) => {
                    if (code !== 0) {
                        console.error(`Worker ${index} exited with code ${code}`);
                        errors.push({
                            chunk: index,
                            error: `Worker exited with code ${code}`,
                            type: 'worker_exit'
                        });
                    }
                });
            });
        });

        await Promise.allSettled(promises);
        
        // Calculate totals
        const totals = {
            totalProcessed: 0,
            totalCreated: 0,
            totalUpdated: 0,
            totalSkipped: 0,
            totalErrors: 0,
            chunksProcessed: results.length,
            errors: errors
        };

        results.forEach(result => {
            totals.totalProcessed += result.processed || 0;
            totals.totalCreated += result.created || 0;
            totals.totalUpdated += result.updated || 0;
            totals.totalSkipped += result.skipped || 0;
            totals.totalErrors += result.errors || 0;
        });

        console.log("=== IMPORT SUMMARY ===");
        console.log(`Chunks processed: ${totals.chunksProcessed}`);
        console.log(`Total rows processed: ${totals.totalProcessed}`);
        console.log(`Products created: ${totals.totalCreated}`);
        console.log(`Products updated: ${totals.totalUpdated}`);
        console.log(`Rows skipped: ${totals.totalSkipped}`);
        console.log(`Errors: ${totals.totalErrors}`);
        
        return totals;
    }
}

export default CSVProcessor;