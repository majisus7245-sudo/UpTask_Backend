import mongoose from 'mongoose'
import color from 'colors'
import { exit } from 'node:process';
import colors from 'colors';
import dns from 'node:dns';

// Node 24 en Windows a veces no logra resolver registros SRV (mongodb+srv) con el DNS del sistema
dns.setServers(['8.8.8.8', '1.1.1.1']);

export const connectDB = async () => {
    try {
        const connection = await mongoose.connect(process.env.DATABASE_URL)

        const url =`${connection.connection.host}:${connection.connection.port}` 

        console.log(colors.magenta.bold(`mongodb conectado en: ${url}`));
        
    } catch (error) {
        console.log(colors.red.bold(error));
        exit(1) 
    }
}