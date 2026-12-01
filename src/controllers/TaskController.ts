import type { Request, Response } from 'express'
import { Types } from 'mongoose';
import Task, { taskStatus } from '../models/Task';
import { IProject } from '../models/Project';

type TaskInput = {
    code: string
    duration: number
    predecessors: string[]
    assignedTo: string | null
}

/**
 * Valida ID, predecesoras y responsable de una tarea.
 * Devuelve un mensaje de error o null si todo es correcto.
 */
async function validateTaskData(project: IProject, data: TaskInput, currentTaskId?: string): Promise<string | null> {
    const projectTasks = await Task.find({ project: project._id }).select('_id code predecessors')

    // ID unico dentro del proyecto
    const code = data.code.trim().toUpperCase()
    const duplicated = projectTasks.find(t => t.code === code && t._id.toString() !== currentTaskId)
    if (duplicated) return `Ya existe una tarea con el ID "${code}" en este proyecto`

    // Predecesoras deben pertenecer al proyecto y no ser la misma tarea
    const ids = new Set(projectTasks.map(t => t._id.toString()))
    for (const pred of data.predecessors) {
        if (pred === currentTaskId) return 'Una tarea no puede ser su propia predecesora'
        if (!ids.has(pred)) return 'Alguna tarea predecesora no pertenece a este proyecto'
    }

    // Evitar ciclos (A -> B -> A)
    if (currentTaskId && data.predecessors.length) {
        const graph = new Map<string, string[]>()
        projectTasks.forEach(t => graph.set(t._id.toString(), t.predecessors.map(p => p.toString())))
        graph.set(currentTaskId, data.predecessors)

        const stack = [...data.predecessors]
        const visited = new Set<string>()
        while (stack.length) {
            const node = stack.pop()!
            if (node === currentTaskId) return 'Las predecesoras generan un ciclo entre tareas'
            if (visited.has(node)) continue
            visited.add(node)
            stack.push(...(graph.get(node) ?? []))
        }
    }

    // Responsable: el manager o un colaborador del proyecto (o null = pendiente por asignar)
    if (data.assignedTo) {
        const isManager = project.manager._id.toString() === data.assignedTo
        const isMember = project.team.some(m => m._id.toString() === data.assignedTo)
        if (!isManager && !isMember) return 'El responsable debe ser el manager o un colaborador del proyecto'
    }

    return null
}

/** Devuelve los IDs (code) de las predecesoras que aun no estan completadas */
async function getBlockingPredecessors(predecessors: Types.ObjectId[]): Promise<string[]> {
    if (!predecessors.length) return []
    const preds = await Task.find({ _id: { $in: predecessors } }).select('code status')
    return preds.filter(p => p.status !== taskStatus.COMPLETED).map(p => p.code || '?')
}

function readTaskInput(body: Request['body']): TaskInput {
    return {
        code: String(body.code ?? ''),
        duration: Number(body.duration),
        predecessors: Array.isArray(body.predecessors) ? [...new Set<string>(body.predecessors.map(String))] : [],
        assignedTo: body.assignedTo ? String(body.assignedTo) : null
    }
}

export class TaskController {

    static createTask = async (req: Request, res: Response) => {
        try {
            const { project } = req
            const input = readTaskInput(req.body)

            const error = await validateTaskData(project, input)
            if (error) return res.status(409).json({ error })

            const task = new Task({
                name: req.body.name,
                description: req.body.description,
                code: input.code,
                duration: input.duration,
                predecessors: input.predecessors.map(id => new Types.ObjectId(id)),
                assignedTo: input.assignedTo
            })

            task.project = project._id as Types.ObjectId
            project.tasks.push(task._id)

            await Promise.all([task.save(), project.save()])

            res.json('Tarea creada correctamente')
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

    static getProjectTasks = async (req: Request, res: Response) => {
        try {
            const { project } = req
            const tasks = await Task.find({
                project: project._id
            }).populate('project')
            res.json(tasks)
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

    static getTaskById = async (req: Request, res: Response) => {
        try {
            const task = await Task.findById(req.task._id)
                .populate({ path: 'assignedTo', select: "_id name email" })
                .populate({ path: 'completedBy.user', select: "_id name email" })
                .populate({ path: 'notes', populate: { path: 'createdBy', select: "_id name email" } })
            res.json(task)
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

    static updateTask = async (req: Request, res: Response) => {
        try {
            const input = readTaskInput(req.body)
            const isManager = req.user._id.toString() === req.project.manager.toString()

            // Solo el manager puede reasignar la tarea
            if (!isManager) input.assignedTo = req.task.assignedTo ? req.task.assignedTo.toString() : null

            const error = await validateTaskData(req.project, input, req.task._id.toString())
            if (error) return res.status(409).json({ error })

            // Si la tarea ya inicio, no se le pueden agregar predecesoras sin completar
            if (req.task.status !== taskStatus.PENDING) {
                const blocking = await getBlockingPredecessors(input.predecessors.map(id => new Types.ObjectId(id)))
                if (blocking.length) {
                    return res.status(409).json({ error: `La tarea ya inicio; no puede depender de tareas sin completar (${blocking.join(', ')})` })
                }
            }

            req.task.name = req.body.name
            req.task.description = req.body.description
            req.task.code = input.code
            req.task.duration = input.duration
            req.task.predecessors = input.predecessors.map(id => new Types.ObjectId(id))
            req.task.assignedTo = input.assignedTo ? new Types.ObjectId(input.assignedTo) : null

            await req.task.save()

            res.json("Tarea actualizada correctamente")
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

    static deleteTask = async (req: Request, res: Response) => {
        try {
            req.project.tasks = req.project.tasks.filter(task => task._id.toString() != req.task._id.toString())
            await Promise.all([req.task.deleteOne(), req.project.save()])

            res.json("Tarea eliminada correctamente")
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

    static updateStatusTask = async (req: Request, res: Response) => {
        try {
            const { status } = req.body

            if (!Object.values(taskStatus).includes(status)) {
                return res.status(400).json({ error: 'Estado no valido' })
            }

            if (status === req.task.status) {
                return res.json("Tarea actualizada correctamente")
            }

            // Una tarea completada ya no puede regresar a otro estado
            if (req.task.status === taskStatus.COMPLETED) {
                return res.status(409).json({ error: 'Una tarea completada no puede cambiar de estado' })
            }

            // Para salir de "pendiente" todas las predecesoras deben estar completadas
            if (status !== taskStatus.PENDING) {
                const blocking = await getBlockingPredecessors(req.task.predecessors)
                if (blocking.length) {
                    return res.status(409).json({ error: `La tarea esta bloqueada. Esperando: ${blocking.join(', ')}` })
                }
            }

            req.task.status = status

            const data = {
                user: req.user._id as Types.ObjectId,
                status
            }
            req.task.completedBy.push(data)
            await req.task.save()

            res.json("Tarea actualizada correctamente")
        } catch (error) {
            res.status(500).json({ error: "Hubo un error" })
        }
    }

}
