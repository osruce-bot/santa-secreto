import React from 'react';
import { Participant } from '../types';

interface ParticipantCardProps {
  participant: Participant;
  allParticipants: Participant[];
  showManualInputs: boolean;
  onUpdate: (id: string, field: keyof Participant, value: string) => void;
  onRemove: (id: string) => void;
  index: number;
}

export const ParticipantCard: React.FC<ParticipantCardProps> = ({ 
  participant, 
  allParticipants,
  showManualInputs,
  onUpdate, 
  onRemove, 
  index 
}) => {
  // Filter out self from potential receivers
  const potentialReceivers = allParticipants.filter(p => p.id !== participant.id && p.name.trim() !== '');

  return (
    <div className="bg-white rounded-lg p-4 shadow-sm border-l-4 border-christmas-red flex flex-col gap-4 animate-fadeIn transition-all">
      <div className="flex flex-col md:flex-row gap-4 items-start md:items-center">
        <div className="bg-christmas-green text-white w-8 h-8 rounded-full flex items-center justify-center font-bold flex-shrink-0 shadow-sm">
          {index + 1}
        </div>
        
        <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex flex-col">
            <label className="text-xs text-gray-500 font-semibold mb-1 uppercase">Nombre</label>
            <input
              type="text"
              value={participant.name}
              onChange={(e) => onUpdate(participant.id, 'name', e.target.value)}
              placeholder="Ej. Juan Pérez"
              className="w-full border-b-2 border-gray-200 focus:border-christmas-red focus:outline-none py-2 bg-transparent transition-colors font-medium"
            />
          </div>
          
          <div className="flex flex-col">
            <label className="text-xs text-gray-500 font-semibold mb-1 uppercase">Teléfono (WhatsApp)</label>
            <input
              type="tel"
              value={participant.phoneNumber}
              onChange={(e) => onUpdate(participant.id, 'phoneNumber', e.target.value)}
              placeholder="Ej. 5512345678"
              className="w-full border-b-2 border-gray-200 focus:border-christmas-gold focus:outline-none py-2 bg-transparent transition-colors font-mono text-sm"
            />
          </div>
        </div>

        <button 
          onClick={() => onRemove(participant.id)}
          className="text-gray-400 hover:text-christmas-red transition-colors p-2 rounded-full hover:bg-red-50"
          aria-label="Eliminar participante"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>

      {showManualInputs && (
        <div className="mt-2 pt-3 border-t border-gray-100 flex items-center gap-3 bg-gray-50 p-2 rounded">
           <div className="text-xl">🎯</div>
           <div className="flex-1">
             <label className="text-xs text-christmas-green font-bold uppercase block mb-1">
               Forzar Regalo A (Opcional)
             </label>
             <select 
                value={participant.forcedReceiverId || ''}
                onChange={(e) => onUpdate(participant.id, 'forcedReceiverId', e.target.value)}
                className="w-full bg-white border border-gray-300 rounded px-2 py-1 text-sm focus:border-christmas-green focus:outline-none"
             >
               <option value="">-- Aleatorio / Sin Forzar --</option>
               {potentialReceivers.map(p => (
                 <option key={p.id} value={p.id}>
                   {p.name || `Participante ${allParticipants.indexOf(p) + 1}`}
                 </option>
               ))}
             </select>
           </div>
        </div>
      )}
    </div>
  );
};