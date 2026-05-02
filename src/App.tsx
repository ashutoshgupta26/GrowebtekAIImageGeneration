/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import { 
  Youtube, 
  Instagram, 
  Image as ImageIcon, 
  Download, 
  Sparkles, 
  Loader2, 
  Upload, 
  X, 
  Layers,
  Palette,
  Maximize,
  LogOut,
  User,
  ShieldCheck,
  Plus,
  Coins,
  History
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, googleProvider, db, ensureUserExists, ADMIN_EMAIL } from './lib/firebase';
import { signInWithPopup, signOut, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot, getDocs, collection, updateDoc, increment, query, where } from 'firebase/firestore';

// Configuration
const AI_MODEL_TEXT = 'gemini-3-flash-preview';
const AI_MODEL_IMAGE = 'gemini-2.5-flash-image';
const CREDIT_COST = 10;

type ProjectType = 'youtube' | 'instagram';
type Style = 'Cinematic' | '3D Render' | 'Cyberpunk' | 'Minimalist' | 'Watercolor' | 'Anime' | 'Abstract';
type Mood = 'Vibrant' | 'Professional' | 'Dark' | 'Dreamy' | 'Nostalgic';

interface AppState {
  projectType: ProjectType;
  style: Style;
  mood: Mood;
  subject: string;
  referenceImage: string | null;
  generatedImage: string | null;
  isGenerating: boolean;
  status: string;
}

interface UserProfile {
  credits: number;
  isAdmin: boolean;
  email: string;
  uid: string;
}

const STYLES: Style[] = ['Cinematic', '3D Render', 'Cyberpunk', 'Minimalist', 'Watercolor', 'Anime', 'Abstract'];
const MOODS: Mood[] = ['Vibrant', 'Professional', 'Dark', 'Dreamy', 'Nostalgic'];

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [state, setState] = useState<AppState>({
    projectType: 'youtube',
    style: 'Cinematic',
    mood: 'Vibrant',
    subject: '',
    referenceImage: null,
    generatedImage: null,
    isGenerating: false,
    status: ''
  });

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        // Run this in background, but we already have the user state
        ensureUserExists(u);
        const userDoc = doc(db, 'users', u.uid);
        const unsubProfile = onSnapshot(userDoc, (doc) => {
          if (doc.exists()) {
            setProfile(doc.data() as UserProfile);
          }
        });
        setLoading(false);
        return () => unsubProfile();
      } else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Login error:', error);
    }
  };

  const logout = () => signOut(auth);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setState(prev => ({ ...prev, referenceImage: reader.result as string }));
      };
      reader.readAsDataURL(file);
    }
  };

  const generateImage = async () => {
    if (!user) {
      alert('Please log in to generate images.');
      return;
    }

    if ((profile?.credits || 0) < CREDIT_COST) {
      alert('Insufficient credits! Please contact admin to purchase more credits.');
      return;
    }

    if (!state.subject.trim()) {
      alert('Please enter a subject or topic for your image!');
      return;
    }

    setState(prev => ({ ...prev, isGenerating: true, status: 'Analyzing your request...' }));
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

      // Step 1: Self-prompting Enhancement using Gemini Flash
      const aspectRatio = state.projectType === 'youtube' ? '16:9' : '9:16';
      const promptEnhancement = await ai.models.generateContent({
        model: AI_MODEL_TEXT,
        contents: `Create a highly detailed, professional, and visually stunning image prompt for an AI image generator. 
        Category: ${state.projectType === 'youtube' ? 'YouTube Thumbnail' : 'Instagram Story'}
        Subject: ${state.subject}
        Style: ${state.style}
        Mood: ${state.mood}
        Dimensions: ${aspectRatio}
        
        The prompt should be descriptive, artistic, and include lighting, composition, and technical details to ensure a masterpiece. 
        Output ONLY the prompt text and nothing else.`
      });

      const enhancedPrompt = promptEnhancement.text || `A ${state.style} style ${state.projectType} ${state.mood} image of ${state.subject}`;
      
      setState(prev => ({ ...prev, status: 'Brewing Growebtek AI magic...' }));

      // Step 2: Generate Image using the enhanced prompt
      const contents: any = {
        parts: [{ text: enhancedPrompt }]
      };

      if (state.referenceImage) {
        const base64Data = state.referenceImage.split(',')[1];
        contents.parts.push({
          inlineData: {
            data: base64Data,
            mimeType: 'image/jpeg'
          }
        });
        contents.parts.push({ text: "Use this image as a direct visual inspiration for style and layout." });
      }

      const response = await ai.models.generateContent({
        model: AI_MODEL_IMAGE,
        contents,
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any
          }
        }
      });

      let imageUrl = null;
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          imageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }

      if (imageUrl) {
        // Deduct credits
        const userDoc = doc(db, 'users', user.uid);
        await updateDoc(userDoc, {
          credits: increment(-CREDIT_COST)
        });
        
        setState(prev => ({ ...prev, generatedImage: imageUrl, isGenerating: false, status: '' }));
      } else {
        throw new Error('No image was generated in the response.');
      }

    } catch (error) {
      console.error('Generation failed:', error);
      alert('Generation failed. Please check your connection and try again.');
      setState(prev => ({ ...prev, isGenerating: false, status: '' }));
    }
  };

  const downloadImage = () => {
    if (!state.generatedImage) return;
    const link = document.createElement('a');
    link.href = state.generatedImage;
    link.download = `growebtek-${Date.now()}.png`;
    link.click();
  };

  const fetchUsers = async () => {
    if (!profile?.isAdmin) return;
    const q = query(collection(db, 'users'));
    const querySnapshot = await getDocs(q);
    const usersList: UserProfile[] = [];
    querySnapshot.forEach((doc) => {
      usersList.push(doc.data() as UserProfile);
    });
    setAllUsers(usersList);
  };

  const addCredits = async (targetUid: string, amount: number) => {
    try {
      const userRef = doc(db, 'users', targetUid);
      await updateDoc(userRef, {
        credits: increment(amount)
      });
      fetchUsers(); // Refresh list
    } catch (error) {
      console.error('Error adding credits:', error);
      alert('Failed to add credits. You might not have permission.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="w-12 h-12 text-blue-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white font-sans selection:bg-blue-500 selection:text-white pb-20">
      {/* Header */}
      <header className="p-6 md:p-10 flex flex-wrap justify-between items-center max-w-7xl mx-auto gap-6">
        <motion.div 
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-3"
        >
          <div className="bg-gradient-to-br from-blue-500 to-indigo-600 p-2 rounded-xl shadow-lg shadow-blue-500/20">
            <Sparkles className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tighter uppercase italic">Growebtek AI</h1>
        </motion.div>
        
        <div className="flex items-center gap-6">
          {user ? (
            <div className="flex items-center gap-4">
              <div className="bg-white/5 border border-white/10 px-4 py-2 rounded-full flex items-center gap-2">
                <Coins className="w-4 h-4 text-yellow-500" />
                <span className="font-bold text-sm">{profile?.credits || 0} Credits</span>
              </div>
              
              {(profile?.isAdmin || user?.email === ADMIN_EMAIL) && (
                <button 
                  onClick={() => {
                    setShowAdmin(!showAdmin);
                    if (!showAdmin) fetchUsers();
                  }}
                  className={`p-2 rounded-full transition-colors ${showAdmin ? 'bg-blue-500 text-white' : 'hover:bg-white/10 text-blue-400'}`}
                >
                  <ShieldCheck className="w-6 h-6" />
                </button>
              )}

              <div className="hidden md:flex flex-col items-end">
                <span className="text-[10px] uppercase tracking-widest opacity-40">Account</span>
                <span className="text-xs font-bold">{user.email?.split('@')[0]}</span>
              </div>
              
              <button 
                onClick={logout}
                className="p-2 hover:bg-white/10 rounded-full text-red-400 transition-colors"
                title="Logout"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <button 
              onClick={login}
              className="px-6 py-2 bg-white text-black rounded-full font-bold text-sm tracking-tight hover:scale-105 transition-transform flex items-center gap-2"
            >
              <User className="w-4 h-4" /> Sign In with Google
            </button>
          )}
        </div>
      </header>

      {/* Admin Panel Overlay */}
      <AnimatePresence>
        {showAdmin && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#0f0f0f] w-full max-w-4xl max-h-[80vh] rounded-3xl border border-white/10 overflow-hidden shadow-2xl flex flex-col">
              <div className="p-8 border-b border-white/10 flex justify-between items-center">
                <div>
                  <h2 className="text-2xl font-bold flex items-center gap-3">
                    <ShieldCheck className="text-blue-500" /> Admin Command Center
                  </h2>
                  <p className="text-sm opacity-40">Manage user accounts and allocate credits.</p>
                </div>
                <button 
                  onClick={() => setShowAdmin(false)}
                  className="p-2 hover:bg-white/10 rounded-full"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-8">
                <div className="space-y-4">
                  {allUsers.length === 0 ? (
                    <div className="text-center p-20 opacity-40">Loading users...</div>
                  ) : (
                    allUsers.map((u) => (
                      <div key={u.uid} className="flex items-center justify-between p-4 bg-white/5 rounded-2xl border border-white/5">
                        <div className="flex items-center gap-4">
                          <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold ${u.isAdmin ? 'bg-blue-500/20 text-blue-500' : 'bg-white/10 text-white/40'}`}>
                            {u.email[0].toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold">{u.email}</p>
                            <p className="text-xs opacity-40 font-mono">{u.uid}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-6">
                          <div className="text-right">
                            <p className="text-[10px] uppercase tracking-widest opacity-40">Credits</p>
                            <p className="font-bold text-yellow-500">{u.credits}</p>
                          </div>
                          <div className="flex gap-2">
                            <button 
                              onClick={() => addCredits(u.uid, 50)}
                              className="px-3 py-1 bg-blue-500/10 text-blue-500 border border-blue-500/20 rounded-lg text-xs font-bold hover:bg-blue-500 hover:text-white transition-all flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> 50
                            </button>
                            <button 
                              onClick={() => addCredits(u.uid, 100)}
                              className="px-3 py-1 bg-blue-500/10 text-blue-500 border border-blue-500/20 rounded-lg text-xs font-bold hover:bg-blue-500 hover:text-white transition-all flex items-center gap-1"
                            >
                              <Plus className="w-3 h-3" /> 100
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12">
        {/* Left Column: Controls */}
        <div className="lg:col-span-5 space-y-10">
          {!user && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-gradient-to-br from-blue-500/20 to-transparent p-8 rounded-3xl border border-blue-500/20"
            >
              <h2 className="text-xl font-bold mb-2">Welcome to Growebtek AI</h2>
              <p className="text-sm opacity-60 mb-6">Create stunning thumbnails and stories in seconds. Sign in to get 20 free credits.</p>
              <button 
                onClick={login}
                className="w-full py-4 bg-white text-black rounded-2xl font-bold uppercase tracking-widest hover:scale-102 transition-transform"
              >
                Get Started
              </button>
            </motion.div>
          )}

          <section className={`space-y-6 ${!user ? 'opacity-20 pointer-events-none' : ''}`}>
            <div>
              <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-blue-500 mb-2 flex items-center gap-2">
                <Maximize className="w-4 h-4" /> 01. Choose Format
              </h2>
              <div className="grid grid-cols-2 gap-4">
                <button 
                  onClick={() => setState(prev => ({ ...prev, projectType: 'youtube' }))}
                  className={`p-6 rounded-2xl border-2 transition-all flex flex-col items-center gap-3 ${
                    state.projectType === 'youtube' 
                      ? 'border-blue-500 bg-blue-500/10 text-blue-500' 
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <Youtube className="w-8 h-8" />
                  <span className="text-sm font-bold uppercase tracking-tight">YouTube Thumbnail</span>
                </button>
                <button 
                  onClick={() => setState(prev => ({ ...prev, projectType: 'instagram' }))}
                  className={`p-6 rounded-2xl border-2 transition-all flex flex-col items-center gap-3 ${
                    state.projectType === 'instagram' 
                      ? 'border-pink-500 bg-pink-500/10 text-pink-500' 
                      : 'border-white/10 bg-white/5 hover:border-white/30'
                  }`}
                >
                  <Instagram className="w-8 h-8" />
                  <span className="text-sm font-bold uppercase tracking-tight">Insta Story</span>
                </button>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-blue-500 mb-2 flex items-center gap-2">
                <Layers className="w-4 h-4" /> 02. Select Subject
              </h2>
              <textarea 
                placeholder="What is your video/story about? (e.g. 'Cyberpunk city street at night' or 'Gaming setup review')"
                className="w-full bg-white/5 border-2 border-white/10 rounded-2xl p-6 focus:border-blue-500 outline-none transition-all resize-none h-32 text-lg"
                value={state.subject}
                onChange={(e) => setState(prev => ({ ...prev, subject: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-blue-500 mb-2 flex items-center gap-2">
                  <Palette className="w-4 h-4" /> 03. Art Style
                </h2>
                <select 
                  className="w-full bg-white/5 border-2 border-white/10 rounded-xl p-4 outline-none focus:border-blue-500 appearance-none"
                  value={state.style}
                  onChange={(e) => setState(prev => ({ ...prev, style: e.target.value as Style }))}
                >
                  {STYLES.map(s => <option key={s} value={s} className="bg-[#050505]">{s}</option>)}
                </select>
              </div>
              <div>
                <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-blue-500 mb-2 flex items-center gap-2">
                  <Sparkles className="w-4 h-4" /> 04. Vibe
                </h2>
                <select 
                  className="w-full bg-white/5 border-2 border-white/10 rounded-xl p-4 outline-none focus:border-blue-500 appearance-none"
                  value={state.mood}
                  onChange={(e) => setState(prev => ({ ...prev, mood: e.target.value as Mood }))}
                >
                  {MOODS.map(m => <option key={m} value={m} className="bg-[#050505]">{m}</option>)}
                </select>
              </div>
            </div>

            <div>
              <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-blue-500 mb-2 flex items-center gap-2">
                <Upload className="w-4 h-4" /> 05. Reference (Optional)
              </h2>
              <div className="flex gap-4 items-center">
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 p-4 rounded-xl border-2 border-dashed border-white/20 bg-white/5 hover:border-white/40 transition-all flex items-center justify-center gap-3 text-sm opacity-60 hover:opacity-100"
                >
                  {state.referenceImage ? (
                    <div className="flex items-center gap-2 font-bold">
                      <span className="truncate max-w-[150px]">Reference Loaded</span>
                      <X 
                        className="w-4 h-4 text-red-500 cursor-pointer" 
                        onClick={(e) => {
                          e.stopPropagation();
                          setState(prev => ({ ...prev, referenceImage: null }));
                        }} 
                      />
                    </div>
                  ) : (
                    <>
                      <ImageIcon className="w-5 h-5 flex-shrink-0" />
                      <span className="truncate">Upload Inspiration</span>
                    </>
                  )}
                </button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  accept="image/*"
                  onChange={handleImageUpload}
                />
              </div>
            </div>

            <div className="space-y-4">
               <button 
                disabled={state.isGenerating}
                onClick={generateImage}
                className="w-full py-6 rounded-2xl bg-gradient-to-r from-blue-500 to-indigo-600 font-bold text-xl uppercase tracking-widest flex items-center justify-center gap-3 shadow-[0_0_40px_rgba(59,130,246,0.3)] hover:shadow-[0_0_60px_rgba(59,130,246,0.5)] transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {state.isGenerating ? (
                  <>
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="text-sm md:text-xl truncate">{state.status}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-6 h-6 group-hover:animate-pulse" />
                    <span>Generate (10 Credits)</span>
                  </>
                )}
              </button>
              <p className="text-[10px] text-center uppercase tracking-widest opacity-30">
                Growebtek AI Image generator • V1.0
              </p>
            </div>
          </section>
        </div>

        {/* Right Column: Preview */}
        <div className="lg:col-span-7">
          <div className="sticky top-10">
            <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-white/40 mb-4 flex items-center gap-2">
              Creative Canvas
            </h2>
            
            <div className={`relative w-full rounded-3xl overflow-hidden border-2 border-white/10 bg-white/5 flex items-center justify-center group ${
              state.projectType === 'youtube' ? 'aspect-video' : 'aspect-[9/16] max-h-[70vh] mx-auto'
            }`}>
              <AnimatePresence mode="wait">
                {state.generatedImage ? (
                  <motion.div 
                    key="generated"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    className="w-full h-full"
                  >
                    <img 
                      src={state.generatedImage} 
                      alt="Generated Visual" 
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
                      <button 
                        onClick={downloadImage}
                        className="p-4 bg-white text-black rounded-full shadow-xl hover:scale-110 transition-transform flex items-center gap-2 font-bold"
                      >
                        <Download className="w-6 h-6" />
                        Download
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div 
                    key="placeholder"
                    className="flex flex-col items-center gap-6 p-10 text-center"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                  >
                    <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center border border-white/10 outline outline-4 outline-white/5">
                      <ImageIcon className="w-10 h-10 text-white/20" />
                    </div>
                    <div className="space-y-2">
                      <p className="text-xl font-bold opacity-60">Ready to Visualize</p>
                      <p className="text-sm opacity-40 max-w-xs">Your custom Growebtek AI image will manifest here.</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Status Overlay for Loading */}
              <AnimatePresence>
                {state.isGenerating && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 bg-[#050505]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-6 p-10 text-center"
                  >
                    <div className="relative">
                       <Loader2 className="w-16 h-16 text-blue-500 animate-[spin_1.5s_linear_infinite]" />
                       <div className="absolute inset-0 flex items-center justify-center">
                          <Sparkles className="w-6 h-6 text-indigo-500 animate-pulse" />
                       </div>
                    </div>
                    <div>
                      <p className="text-2xl font-bold uppercase tracking-tighter mb-2">{state.status}</p>
                      <p className="text-xs uppercase tracking-widest text-white/40">Powered by the Growebtek AI Intelligent Art Engine</p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-20 p-10 border-t border-white/5 text-center flex flex-col items-center gap-4">
        <p className="text-[10px] uppercase tracking-[0.4em] opacity-20">
          Empowering Creators with Growebtek AI
        </p>
        <div className="flex gap-4 opacity-40 hover:opacity-100 transition-opacity">
           <History className="w-4 h-4 cursor-pointer" />
           <Palette className="w-4 h-4 cursor-pointer" />
           <Layers className="w-4 h-4 cursor-pointer" />
        </div>
      </footer>
    </div>
  );
}
