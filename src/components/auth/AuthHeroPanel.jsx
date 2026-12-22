import React from 'react'
import { CupSoda, ShieldCheck } from 'lucide-react'
import AuthSupportLinks from './AuthSupportLinks'

const HERO_IMAGE = '/images/sidebar-shake.jpg'

export default function AuthHeroPanel({
  shopName = 'Fresh Sip',
  logoUrl = '/pos-logo-new.png',
  subtitle = 'Beverage & Dessert POS Suite',
  badges = ['Custom Recipes', 'POS Billing', 'Smart Inventory', 'Offline Ready'],
  description = 'Configurable beverage & dessert point of sale, batch production, smart recipes, suppliers & daily cash management.',
  contact = {},
  footerPrompt,
  footerActionLabel,
  onFooterAction,
}) {
  return (
    <div className="relative hidden h-full min-h-0 select-none flex-col justify-between overflow-hidden bg-[#073314] p-10 text-white lg:flex">
      <img
        src={HERO_IMAGE}
        alt="Fresh Sip Beverage Shop"
        className="absolute inset-0 h-full w-full scale-[1.02] object-cover object-center opacity-85"
        onError={(e) => {
          e.currentTarget.style.display = 'none'
        }}
      />

      {/* Soda Shop Deep Forest Green Duotone Tint matching Pharmacy POS Hero */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(15, 86, 33, 0.65) 0%, rgba(10, 66, 26, 0.80) 48%, rgba(7, 51, 20, 0.96) 100%)',
          mixBlendMode: 'multiply',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(27, 122, 47, 0.24) 0%, rgba(10, 66, 26, 0.36) 55%, rgba(7, 51, 20, 0.92) 100%)',
        }}
      />

      {/* Subtle Ambient Rings */}
      <div className="pointer-events-none absolute -top-20 -left-20 h-72 w-72 rounded-full border border-[#b5e1bf]/20" />
      <div className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full border border-[#d9f0de]/15" />

      {/* Top Brand Mark */}
      <div className="relative z-10 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-white p-1 shadow-md">
          <img
            src={logoUrl || '/pos-logo-new.png'}
            alt={shopName}
            className="h-full w-full object-contain"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        </div>
        <div>
          <span className="block text-sm leading-tight font-bold tracking-wide text-white">
            {shopName}
          </span>
          <span className="flex items-center gap-1 text-[11px] font-medium text-[#d9f0de]/90">
            <CupSoda size={11} className="text-[#b5e1bf]" />
            <span>{subtitle}</span>
          </span>
        </div>
      </div>

      {/* Bottom-Centered Overlay Summary, Support Links & CTA */}
      <div className="relative z-10 flex flex-col items-center pb-4 text-center">
        <div className="mb-5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium text-white/90">
          {badges.map((badge, index) => (
            <span
              key={badge}
              className={`rounded-full border px-3 py-1 backdrop-blur-sm ${
                index === badges.length - 1
                  ? 'flex items-center gap-1 border-[#b5e1bf]/40 bg-[#268337]/40 text-[#edf7ef]'
                  : 'border-white/20 bg-white/10'
              }`}
            >
              {index === badges.length - 1 && <ShieldCheck size={12} />}
              {badge}
            </span>
          ))}
        </div>

        <p className="mb-1 max-w-sm text-xs leading-relaxed text-[#edf7ef]/90 sm:text-sm">
          {description}
        </p>

        <AuthSupportLinks contact={contact} />

        {footerActionLabel && onFooterAction && (
          <div className="flex flex-col items-center gap-1 pt-1">
            {footerPrompt && (
              <span className="text-xs text-[#d9f0de]/85 italic">{footerPrompt}</span>
            )}
            <button
              type="button"
              onClick={onFooterAction}
              className="cursor-pointer text-sm font-bold text-white underline underline-offset-4 transition hover:text-[#b5e1bf]"
            >
              {footerActionLabel}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
