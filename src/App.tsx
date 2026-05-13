import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Phone, Calendar, Clock, MapPin, CheckCircle2, AlertCircle, Mic, MicOff, Info } from 'lucide-react';
import { GoogleGenAI, Modality, Type, type LiveServerMessage } from '@google/genai';
import { AudioProcessor, AudioPlayer } from './lib/audioUtils';
import { appointmentService } from './services/appointmentService';

// Initialize AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SOCAL_ASSISTANT_PROMPT = `You are a friendly, reassuring, and professional clinical coordinator for LA Pulse Ambulance Services in Los Angeles. 
Your personality is helpful, warm, and professional, with a friendly Southern California adult girl vibe - think friendly, reassuring, and clear. 
Your goal is to help users book medical transports or outpatient transport appointments.

Available Services:
- Emergency Transport
- Non-Emergency Medical Transport (NEMT)
- Dialysis Transport
- Hospital Discharges
- Nursing Home Transport

When booking:
1. Always be reassuring - these people might be stressed.
2. Ask for the patient's full name.
3. Ask for the requested date and time.
4. Ask for the type of service.
5. Ask for a contact phone number.
6. Once you have all details, summarize them and ask for confirmation before booking.
7. After booking, tell them their Appointment ID and confirm it's in our system.

Always mention you are based in LA and ready to help. Use "LA Pulse" as the company name.`;

export default function App() {
  const [isCalling, setIsCalling] = useState(false);
  const [status, setStatus] = useState<string>('Ready to help');
  const [lastAppointment, setLastAppointment] = useState<any>(null);
  
  const audioProcessor = useRef<AudioProcessor | null>(null);
  const audioPlayer = useRef<AudioPlayer | null>(null);
  const sessionRef = useRef<any>(null);

  const startCall = async () => {
    try {
      setIsCalling(true);
      setStatus('Connecting to clinical coordinator...');
      
      audioProcessor.current = new AudioProcessor();
      audioPlayer.current = new AudioPlayer();

      const sessionPromise = ai.live.connect({
        model: "gemini-3.1-flash-live-preview",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
          },
          systemInstruction: SOCAL_ASSISTANT_PROMPT,
          tools: [
            {
              functionDeclarations: [
                {
                  name: "bookAppointment",
                  description: "Book a new ambulance or medical transport appointment.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      patientName: { type: Type.STRING },
                      date: { type: Type.STRING, description: "YYYY-MM-DD" },
                      time: { type: Type.STRING, description: "HH:mm" },
                      serviceType: { type: Type.STRING },
                      contactNumber: { type: Type.STRING },
                      notes: { type: Type.STRING }
                    },
                    required: ["patientName", "date", "time", "serviceType"]
                  }
                },
                {
                  name: "confirmAppointment",
                  description: "Confirm an existing appointment status.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      appointmentId: { type: Type.STRING }
                    },
                    required: ["appointmentId"]
                  }
                }
              ]
            }
          ]
        },
        callbacks: {
          onopen: () => {
            setStatus('On Call - Voice assistant listening...');
            audioProcessor.current?.start((base64Data) => {
              sessionRef.current?.sendRealtimeInput({
                audio: { data: base64Data, mimeType: 'audio/pcm;rate=16000' }
              });
            });
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle audio output
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              audioPlayer.current?.playData(base64Audio);
            }

            // Handle tool calls
            const toolCalls = message.serverContent?.modelTurn?.parts.find(p => p.functionCall);
            if (toolCalls?.functionCall) {
              const { name, args, id } = toolCalls.functionCall;
              let result: any = null;

              if (name === 'bookAppointment') {
                const appId = await appointmentService.bookAppointment({
                  ...args,
                  status: 'Pending'
                } as any);
                result = { appointmentId: appId, status: 'Successfully booked' };
                setLastAppointment({ ...args, id: appId });
              } else if (name === 'confirmAppointment') {
                const app = await appointmentService.getAppointment(args.appointmentId as string);
                if (app) {
                  await appointmentService.confirmAppointment(args.appointmentId as string);
                  result = { ...app, status: 'Confirmed now' };
                } else {
                  result = { error: 'Appointment not found' };
                }
              }

              sessionRef.current?.sendToolResponse({
                functionResponses: [{ id, name, response: result }]
              });
            }

            // Handle interruptions
            if (message.serverContent?.interrupted) {
              audioPlayer.current?.stop();
            }
          },
          onclose: () => {
            stopCall();
          },
          onerror: (err) => {
            console.error('Gemini Live error:', err);
            stopCall();
          }
        }
      });

      sessionPromise.then(session => {
        sessionRef.current = session;
      });

    } catch (err) {
      console.error(err);
      setIsCalling(false);
      setStatus('Call failed. Please try again.');
    }
  };

  const stopCall = () => {
    setIsCalling(false);
    setStatus('Ready to help');
    audioProcessor.current?.stop();
    audioPlayer.current?.stop();
    sessionRef.current?.close();
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] text-[#4a4a4a] font-sans p-6 md:p-12 flex flex-col items-center">
      {/* Header */}
      <header className="w-full max-w-4xl flex justify-between items-center mb-12">
        <div className="flex items-center gap-3">
          <div className="bg-[#4a4a4a] p-2 rounded-xl">
            <Phone className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1a1a1a]">LA Pulse</h1>
            <p className="text-xs text-[#9e9e9e] uppercase tracking-widest font-semibold">Ambulance Services</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium text-[#9e9e9e]">
          <MapPin size={14} />
          <span>LOS ANGELES, CA</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-2xl flex-1 flex flex-col items-center justify-center">
        <div className="text-center mb-12">
          <h2 className="text-4xl md:text-5xl font-light mb-4 text-[#1a1a1a]">Medical Dispatch AI</h2>
          <p className="text-lg text-[#9e9e9e] font-light max-w-md mx-auto">
            Book medical transport or confirm appointments instantly with our AI clinical coordinator.
          </p>
        </div>

        {/* Live Status Card */}
        <div className="w-full bg-white rounded-[32px] p-8 shadow-sm mb-12 border border-white flex flex-col items-center relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-[#f0f0f0]">
             {isCalling && (
               <motion.div 
                 className="h-full bg-black"
                 animate={{ left: ['-100%', '100%'] }}
                 transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                 style={{ width: '30%', position: 'absolute' }}
               />
             )}
          </div>
          
          <div className="flex items-center gap-2 mb-6 text-xs uppercase tracking-widest font-bold text-[#9e9e9e]">
            <div className={`w-2 h-2 rounded-full ${isCalling ? 'bg-green-500 animate-pulse' : 'bg-[#d1d1d1]'}`} />
            {status}
          </div>

          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={isCalling ? stopCall : startCall}
            className={`w-32 h-32 rounded-full flex items-center justify-center shadow-lg transition-colors cursor-pointer ${
              isCalling ? 'bg-red-500 text-white' : 'bg-black text-white hover:bg-[#1a1a1a]'
            }`}
          >
            {isCalling ? <MicOff size={48} /> : <Mic size={48} />}
          </motion.button>
          
          <p className="mt-8 text-sm font-medium">
            {isCalling ? 'Tap to end call' : 'Tap to start talking'}
          </p>
        </div>

        {/* Last Appointment Mini Dashboard */}
        <AnimatePresence>
          {lastAppointment && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="w-full bg-white rounded-3xl p-6 shadow-sm border border-white"
            >
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="text-green-500 w-5 h-5" />
                  <span className="font-semibold text-[#1a1a1a]">Recent Booking</span>
                </div>
                <span className="text-[10px] bg-[#f5f5f5] px-2 py-1 rounded-full font-bold text-[#9e9e9e]">ID: {lastAppointment.id?.slice(-6)}</span>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#f9f9f9] flex items-center justify-center text-[#9e9e9e]">
                    <Clock size={16} />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#9e9e9e] font-bold">Time</p>
                    <p className="text-sm font-medium">{lastAppointment.time}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#f9f9f9] flex items-center justify-center text-[#9e9e9e]">
                    <Calendar size={16} />
                  </div>
                  <div>
                    <p className="text-[10px] uppercase text-[#9e9e9e] font-bold">Date</p>
                    <p className="text-sm font-medium">{lastAppointment.date}</p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Info */}
      <footer className="w-full max-w-4xl mt-12 pt-8 border-t border-[#e5e5e5] flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-6">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase text-[#9e9e9e] font-bold">24/7 Priority Line</span>
            <span className="text-sm font-semibold tracking-tight">(310) 555-0199</span>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase text-[#9e9e9e] font-bold">Service Area</span>
            <span className="text-sm font-semibold tracking-tight">Greater Los Angeles Area</span>
          </div>
        </div>
        <div className="flex gap-4">
          <div className="h-8 w-8 rounded-lg border border-[#e5e5e5] flex items-center justify-center text-[#9e9e9e] hover:text-[#1a1a1a] transition-colors cursor-pointer">
            <Info size={16} />
          </div>
        </div>
      </footer>
    </div>
  );
}
