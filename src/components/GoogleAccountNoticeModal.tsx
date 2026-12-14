import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ShieldCheck } from 'lucide-react';

interface GoogleAccountNoticeModalProps {
  open: boolean;
  email: string;
  onContinue: () => void;
}

export const GoogleAccountNoticeModal: React.FC<GoogleAccountNoticeModalProps> = ({
  open,
  email,
  onContinue,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-account-notice-title"
      className="fixed inset-0 z-[80] flex items-center justify-center p-5 bg-black/80 backdrop-blur-md"
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="surface-luxury-card w-full max-w-[440px] rounded-2xl p-7 sm:p-8 text-center"
      >
        <div className="w-12 h-12 rounded-2xl bg-white/[0.07] border border-white/[0.14] flex items-center justify-center mx-auto mb-5">
          <ShieldCheck className="w-6 h-6 text-white" />
        </div>

        <p className="text-[11px] uppercase tracking-[0.26em] text-[#8A92A2] mb-2">
          Authentication Policy
        </p>

        <h2
          id="google-account-notice-title"
          className="font-luxury text-[32px] font-semibold leading-tight text-white"
        >
          Google Account Linked
        </h2>

        <p className="mt-4 text-[13.5px] leading-relaxed text-[#B6BDCB]">
          Your Valence account{' '}
          {email && <span className="text-white font-medium">({email})</span>} has been created
          with <span className="text-white font-medium">Google Authentication</span>.
        </p>

        <div className="mt-4 rounded-xl bg-white/[0.04] border border-white/[0.09] px-4 py-3.5 text-[13px] leading-relaxed text-[#D4DAE4]">
          Please note: For your account security, future sign-ins to this account will be accessible
          through <span className="text-white font-semibold">Google Authentication only</span>.
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="btn-luxury mt-6 w-full py-3 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Continue to Workspace</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </motion.div>
    </div>
  );
};
