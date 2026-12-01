import { Request, Response } from "express"
import User from "../models/User"
import { printColor } from "../helpers"
import Project from "../models/Project"
import Task from "../models/Task"

export class TeamMemberController { 
    static findMemberByEmail = async (req : Request, res : Response) => {
        const { email } = req.body

        //Find User
        const user = await User.findOne({email}).select('_id email name')
        if(!user){
            const error = new Error('Usuario no encontrado')
            return res.status(404).json({error : error.message})
        }

        res.json(user)

    }
    static getProjectTeam = async (req : Request, res : Response) => {
        const project = await Project.findById(req.project._id).populate({
            path: 'team',
            select: 'id email name'
        })

        res.json(project.team)
    }

    static addMemeberById = async (req : Request, res : Response) => {
        const { id } = req.body
        
        const user = await User.findById(id).select('_id')
        if(!user){
            const error = new Error('Usuario no encontrado')
            return res.status(404).json({error : error.message})
        }

        if(req.project.team.some(team => team._id.toString() === user._id.toString())){
            const error = new Error('El usuario ya existe en el proyecto')
            return res.status(409).json({error : error.message})
        }

        req.project.team.push(user._id)
        await req.project.save()

        res.send('Usuario agregado correctamente')
    }

    static removeMemeberById = async (req : Request, res : Response) => {
        const { userId } = req.params

        if(!req.project.team.some(team => team._id.toString() === userId)){
            const error = new Error('El usuario no existe en el proyecto')
            return res.status(409).json({error : error.message})
        }

        req.project.team = req.project.team.filter(teamMember => teamMember._id.toString() !== userId)
        await Promise.all([
            req.project.save(),
            // Sus tareas quedan pendientes por asignar
            Task.updateMany({ project: req.project._id, assignedTo: userId }, { assignedTo: null })
        ])

        res.send('Usuario eliminado correctamente')
    }
}