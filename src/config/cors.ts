import { CorsOptions } from 'cors'

// Quita espacios y la "/" final para comparar origenes de forma exacta
const normalize = (url: string) => url.trim().replace(/\/+$/, '')

export const corsConfig: CorsOptions = {
    origin: function(origin, callback){
        // FRONTEND_URL puede tener varias URLs separadas por coma
        const whiteList = (process.env.FRONTEND_URL ?? '')
            .split(',')
            .map(normalize)
            .filter(Boolean)

        // Peticiones sin Origin (health checks de Render, Postman, abrir la URL directo)
        // no son peticiones cruzadas de navegador: CORS no aplica, se dejan pasar.
        // La seguridad real la dan la autenticacion JWT y las validaciones.
        if(!origin){
            return callback(null, true)
        }

        if(whiteList.includes(normalize(origin))){
            callback(null, true)
        }else{
            console.log(`CORS bloqueado para: ${origin}. Permitidos: ${whiteList.join(', ') || '(FRONTEND_URL vacio)'}`)
            callback(new Error('Error de CORS'))
        }
    }
}
