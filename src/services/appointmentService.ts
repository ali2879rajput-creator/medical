import { 
  collection, 
  addDoc, 
  updateDoc, 
  doc, 
  getDoc, 
  serverTimestamp,
  type DocumentReference
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface Appointment {
  patientName: string;
  date: string;
  time: string;
  serviceType?: string;
  status: 'Pending' | 'Confirmed' | 'Cancelled';
  contactNumber?: string;
  notes?: string;
}

const APPOINTMENTS_COLLECTION = 'appointments';

export const appointmentService = {
  async bookAppointment(appointment: Appointment): Promise<string> {
    try {
      const docRef = await addDoc(collection(db, APPOINTMENTS_COLLECTION), {
        ...appointment,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return docRef.id;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, APPOINTMENTS_COLLECTION);
      return '';
    }
  },

  async confirmAppointment(appointmentId: string): Promise<void> {
    try {
      const docRef = doc(db, APPOINTMENTS_COLLECTION, appointmentId);
      await updateDoc(docRef, {
        status: 'Confirmed',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `${APPOINTMENTS_COLLECTION}/${appointmentId}`);
    }
  },

  async getAppointment(appointmentId: string): Promise<Appointment | null> {
    try {
      const docRef = doc(db, APPOINTMENTS_COLLECTION, appointmentId);
      const docSnap = await getDoc(docRef);
      if (docSnap.exists()) {
        return docSnap.data() as Appointment;
      }
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `${APPOINTMENTS_COLLECTION}/${appointmentId}`);
      return null;
    }
  }
};
