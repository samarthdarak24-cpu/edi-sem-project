import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../system/AuthContext';
import { Sprout, Leaf, ShoppingBag, Users } from 'lucide-react';

export const LoginPage: React.FC = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('farmer@demo.com');
  const [password, setPassword] = useState('password123');
  const [name, setName] = useState('');
  const [role, setRole] = useState('FARMER');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // The server is authoritative about the account's role. Routing on local
      // form state would send a user to a dashboard their token cannot access.
      let effectiveRole = role;
      if (isLogin) {
        const u = await login(email, password);
        effectiveRole = u.role;
      } else {
        await register(name, email, password, role);
      }
      const prefix = effectiveRole === 'FARMER' ? '/farmer' : effectiveRole === 'BUYER' ? '/buyer' : effectiveRole === 'FPO' ? '/fpo' : '/admin';
      navigate(`${prefix}/dashboard`);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const demoAccounts = [
    { email: 'farmer@demo.com', role: 'Farmer', icon: Leaf, color: 'bg-green-50 text-green-700' },
    { email: 'buyer@demo.com', role: 'Buyer', icon: ShoppingBag, color: 'bg-blue-50 text-blue-700' },
    { email: 'fpo@demo.com', role: 'FPO', icon: Users, color: 'bg-purple-50 text-purple-700' },
  ];

  return (
    <div className="min-h-screen bg-background flex">
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-brand-dark via-brand-deep to-background-darkForest items-center justify-center p-12 relative overflow-hidden">
        <div className="absolute inset-0 opacity-20"><img src="https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1200&q=80" alt="" className="w-full h-full object-cover" /></div>
        <div className="absolute inset-0 bg-gradient-to-t from-brand-dark/80 to-transparent" />
        <div className="relative z-10 text-white">
          <div className="flex items-center gap-3 mb-6"><div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center"><Sprout className="w-6 h-6 text-brand-fresh" /></div><span className="font-display font-extrabold text-2xl">KisanNexus</span></div>
          <h1 className="text-4xl font-display font-extrabold mb-4">Modern Agricultural Intelligence Platform</h1>
          <p className="text-white/70 text-lg">Connect with buyers, verify quality with AI, and manage your farm operations seamlessly.</p>
        </div>
      </div>
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-2 mb-8"><div className="w-10 h-10 rounded-xl bg-brand-subtle flex items-center justify-center"><Sprout className="w-5 h-5 text-brand-deep" /></div><span className="font-display font-extrabold text-xl text-foreground">KisanNexus</span></div>
          <h2 className="text-2xl font-display font-bold text-foreground">{isLogin ? 'Welcome back' : 'Create account'}</h2>
          <p className="text-foreground-secondary text-sm mt-1">{isLogin ? 'Sign in to your account' : 'Join the KisanNexus platform'}</p>
          {error && <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>}
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {!isLogin && <>
              <div><label className="text-xs font-semibold text-foreground-secondary">FULL NAME</label><input value={name} onChange={(e) => setName(e.target.value)} required className="mt-1.5 w-full h-11 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh" placeholder="Enter your name" /></div>
              <div><label className="text-xs font-semibold text-foreground-secondary">ROLE</label><select value={role} onChange={(e) => setRole(e.target.value)} className="mt-1.5 w-full h-11 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"><option value="FARMER">Farmer</option><option value="BUYER">Buyer</option><option value="FPO">FPO</option></select></div>
            </>}
            <div><label className="text-xs font-semibold text-foreground-secondary">EMAIL</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1.5 w-full h-11 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh" placeholder="Enter your email" /></div>
            <div><label className="text-xs font-semibold text-foreground-secondary">PASSWORD</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required className="mt-1.5 w-full h-11 px-3 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh" placeholder="Enter your password" /></div>
            <button type="submit" disabled={loading} className="w-full h-11 rounded-xl bg-brand-deep text-white text-sm font-semibold hover:bg-background-darkForest transition-colors disabled:opacity-50">{loading ? 'Processing...' : isLogin ? 'Sign In' : 'Create Account'}</button>
          </form>
          <div className="mt-6 text-center"><button onClick={() => { setIsLogin(!isLogin); setError(''); }} className="text-sm text-brand-primary font-semibold hover:underline">{isLogin ? "Don't have an account? Register" : 'Already have an account? Sign In'}</button></div>
          {isLogin && <div className="mt-6"><div className="text-xs font-semibold text-foreground-secondary mb-3">QUICK DEMO ACCESS</div><div className="space-y-2">{demoAccounts.map((d) => { const Icon = d.icon; return (<button key={d.email} onClick={() => { setEmail(d.email); setPassword('password123'); setRole(d.role.toUpperCase()); }} className={`w-full flex items-center gap-3 p-3 rounded-xl border border-border hover:border-brand-fresh/30 transition-all ${d.color}`}><Icon className="w-4 h-4" /><div className="text-left"><div className="text-xs font-semibold">{d.role}</div><div className="text-[10px] opacity-70">{d.email}</div></div></button>); })}</div></div>}
        </div>
      </div>
    </div>
  );
};
