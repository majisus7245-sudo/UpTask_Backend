import mongoose, { Schema, Document, Types } from 'mongoose'
import Note from './Note'

export const taskStatus = {
    PENDING: 'pending',
    ON_HOLD: 'onHold',
    IN_PROGRESS: 'inProgress',
    UNDER_REVIEW: 'underReview',
    COMPLETED: 'completed'
} as const

export type TaskStatus = typeof taskStatus[keyof typeof taskStatus]

export interface ITask extends Document {
    code: string
    duration: number
    predecessors: Types.ObjectId[]
    assignedTo: Types.ObjectId | null
    name: string
    description: string
    project: Types.ObjectId
    status: TaskStatus
    completedBy: {
        user: Types.ObjectId,
        status: TaskStatus
    }[],
    notes: Types.ObjectId[]
}

export const TaskSchema : Schema = new Schema({
    code: {
        type: String,
        trim: true,
        uppercase: true,
        default: ''
    },
    duration: {
        type: Number,
        min: 0.001,
        default: 1
    },
    predecessors: [
        {
            type: Types.ObjectId,
            ref: 'Task'
        }
    ],
    assignedTo: {
        type: Types.ObjectId,
        ref: 'User',
        default: null
    },
    name: {
        type: String,
        trim: true,
        required: true
    },
    description: {
        type: String,
        trim: true,
        required: true
    },
    project: {
        type: Types.ObjectId,
        ref: 'Project'
    },
    status: {
        type: String,
        enum: Object.values(taskStatus),
        default: taskStatus.PENDING
    },
    completedBy:[
        {
            user : {
                type: Types.ObjectId,
                ref: 'User',
                default: null
        
            },
            status: {
                type: String,
                enum: Object.values(taskStatus),
                default: taskStatus.PENDING
            }
        }    
    ],
    notes: [
        {
            type: Types.ObjectId,
            ref: 'Note'
        }
    ]
}, {timestamps: true})

//Middleware
TaskSchema.pre('deleteOne', { document: true }, async function () {
    const taskId = this._id
    if(!taskId) return
        
    await Note.deleteMany({task: taskId})
    // Quitar esta tarea como predecesora de otras
    await mongoose.model('Task').updateMany({predecessors: taskId}, {$pull: {predecessors: taskId}})
})

const Task = mongoose.model<ITask>('Task', TaskSchema)

export default Task