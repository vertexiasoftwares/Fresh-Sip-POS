import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiFetch } from '../lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [loading, setLoading] = useState(true)
  const [backendOffline, setBackendOffline] = useState(false)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [setupBusinessPreview, setSetupBusinessPreview] = useState(null)
  const [license, setLicense] = useState(null)
  const [licenseEnforced, setLicenseEnforced] = useState(false)
  const [licenseRegistration, setLicenseRegistration] = useState(null)
  const [user, setUser] = useState(null)
  const [business, setBusiness] = useState(null)
  const [branches, setBranches] = useState([])
  const [modules, setModules] = useState([])

  const loadBusinessContext = useCallback(async () => {
    const data = await apiFetch('/api/business')
    setBusiness(data.business)
    setBranches(data.branches || [])
    setModules(data.modules || [])
    return data
  }, [])

  const bootstrap = useCallback(async () => {
    setLoading(true)
    setBackendOffline(false)
    try {
      const setupStatus = await apiFetch('/api/setup/status')
      setNeedsSetup(Boolean(setupStatus.needsSetup))
      setSetupBusinessPreview(setupStatus.business ?? null)
      setLicenseEnforced(Boolean(setupStatus.licenseEnforced))
      setLicense(setupStatus.license ?? null)
      setLicenseRegistration(setupStatus.registration ?? null)

      if (setupStatus.needsSetup) {
        setUser(null)
        setBusiness(null)
        setBranches([])
        setModules([])
        return
      }

      if (setupStatus.licenseEnforced && !setupStatus.license?.accessAllowed) {
        setUser(null)
        setBusiness(null)
        setBranches([])
        setModules([])
        return
      }

      try {
        const me = await apiFetch('/api/auth/me')
        setUser(me.user)
        await loadBusinessContext()
      } catch {
        setUser(null)
        setBusiness(null)
        setBranches([])
        setModules([])
      }
    } catch {
      // Backend unreachable — never treat as setup or valid login state
      setBackendOffline(true)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [loadBusinessContext])

  useEffect(() => {
    bootstrap()
  }, [bootstrap])

  useEffect(() => {
    if (!licenseEnforced) return
    const checkLicense = async () => {
      try {
        const res = await apiFetch('/api/license/status')
        if (res?.license) setLicense(res.license)
        if (res?.registration) setLicenseRegistration(res.registration)
      } catch {
        // Ignore transient network errors
      }
    }
    const timer = window.setInterval(checkLicense, 15000)
    const onFocus = () => void checkLicense()
    const onLocked = () => void checkLicense()
    window.addEventListener('focus', onFocus)
    window.addEventListener('vertexia-license-locked', onLocked)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('vertexia-license-locked', onLocked)
    }
  }, [licenseEnforced])

  const login = async ({ identifier, password, branchId }) => {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { identifier, password, branchId },
    })
    setUser(res.user)
    setNeedsSetup(false)
    await loadBusinessContext()
    return res.user
  }

  const completeSetup = async (payload) => {
    const res = await apiFetch('/api/setup/initialize', {
      method: 'POST',
      body: payload,
    })
    setNeedsSetup(false)
    if (res.license) setLicense(res.license)
    if (res.registration) setLicenseRegistration(res.registration)
    if (res.requiresActivation) {
      setLicenseEnforced(true)
      setUser(null)
      return res.user
    }
    setUser(res.user)
    await loadBusinessContext()
    return res.user
  }

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
      setBusiness(null)
      setBranches([])
      setModules([])
    }
  }

  const selectBranch = async (branchId) => {
    const res = await apiFetch('/api/auth/select-branch', {
      method: 'POST',
      body: { branchId },
    })
    setUser((prev) => (prev ? { ...prev, activeBranchId: res.activeBranchId } : prev))
    return res.activeBranchId
  }

  const value = {
    loading,
    backendOffline,
    needsSetup,
    setupBusinessPreview,
    license,
    licenseEnforced,
    licenseRegistration,
    user,
    business,
    branches,
    modules,
    setBusiness,
    setBranches,
    setModules,
    refreshBusiness: loadBusinessContext,
    refreshAuth: bootstrap,
    login,
    completeSetup,
    logout,
    selectBranch,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return ctx
}
