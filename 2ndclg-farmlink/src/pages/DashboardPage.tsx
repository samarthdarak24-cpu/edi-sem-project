import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Leaf, LogOut, LayoutDashboard } from 'lucide-react';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { role } = useParams<{ role: string }>();

  const handleLogout = () => {
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-[#F7F5ED] p-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-7xl mx-auto"
      >
        {/* Header */}
        <div className="bg-white/70 backdrop-blur-xl rounded-3xl p-8 shadow-lg mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#234D2C] flex items-center justify-center">
                <Leaf className="w-8 h-8 text-[#D7F45B]" strokeWidth={2} />
              </div>
              <div>
                <h1 className="text-3xl font-bold text-[#234D2C]">
                  {role?.charAt(0).toUpperCase() + role?.slice(1)} Dashboard
                </h1>
                <p className="text-[#6F756D]">Welcome to your KisanNexus dashboard</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-6 py-3 bg-[#234D2C] text-white rounded-xl hover:bg-[#4F7F3A] transition-all"
            >
              <LogOut className="w-5 h-5" />
              Logout
            </button>
          </div>
        </div>

        {/* Dashboard Content */}
        <div className="bg-white/70 backdrop-blur-xl rounded-3xl p-12 shadow-lg">
          <div className="text-center space-y-6">
            <LayoutDashboard className="w-24 h-24 mx-auto text-[#234D2C] opacity-20" />
            <h2 className="text-2xl font-bold text-[#234D2C]">
              Dashboard Coming Soon
            </h2>
            <p className="text-[#6F756D] max-w-md mx-auto">
              Your personalized {role} dashboard is under development. You'll soon be able to manage your activities, view analytics, and connect with buyers/sellers.
            </p>
            <button
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-2 px-8 py-3 bg-[#234D2C] text-white rounded-xl hover:bg-[#4F7F3A] transition-all"
            >
              Return to Home
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
