import mongoose from "mongoose"
import { config } from "dotenv"

config()


const connectDb = async () => {
    try {
        const connetionInstance = await mongoose.connect(`${process.env.MONGO_DB_URI}`,
            {
                maxPoolSize: 10,                // Maximum 10 connections
                minPoolSize: 5,                 // Minimum 5 connections
                maxIdleTimeMS: 10000,           // Close idle connections after 10s
                serverSelectionTimeoutMS: 5000,
                socketTimeoutMS: 45000,
            }
        )
        console.log(`\n MongoDB connected: DB HOST: ${connetionInstance.connection.host}`)
    } catch (error) {
        console.log("MONGODB CONNECTION FAILED !!:", error)
        process.exit(1)
    }
}

export default connectDb