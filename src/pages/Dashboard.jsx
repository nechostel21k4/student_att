import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { API_BASE_URL } from '../config';
import { 
    User, MapPin, LogOut, Activity, CheckCircle, Home, 
    Clock, Settings, ScanFace, PanelLeft, ArrowRight, FileText, 
    Users, Shield, AlertCircle, Megaphone, IndianRupee, ChevronRight, Utensils,
    Coffee, Soup, Sandwich, Pizza
} from 'lucide-react';

import axios from 'axios';
import toast from 'react-hot-toast';
import { useStudent } from '../context/StudentContext';
import { getCachedImage } from '../services/imageDb';
import { getToken, getStudentId } from '../services/studentStorage';

const NavItem = ({ icon: Icon, label, active, onClick, danger, isSidebarExpanded }) => (
    <div
        onClick={onClick}
        style={{
            display: 'flex', alignItems: 'center', gap: '16px',
            padding: '16px', borderRadius: '12px', cursor: 'pointer',
            background: active ? 'rgba(37, 99, 235, 0.1)' : 'transparent',
            color: danger ? 'var(--error)' : (active ? 'var(--primary)' : 'var(--text-muted)'),
            transition: 'all 0.3s ease',
            justifyContent: isSidebarExpanded ? 'flex-start' : 'center',
            marginBottom: '8px'
        }}
    >
        <Icon size={24} />
        {isSidebarExpanded && <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>}
    </div>
);

const getDistanceFromLatLonInMeters = (lat1, lon1, lat2, lon2) => {
    const R = 6371e3; // metres
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c; // in metres
    return d;
};

const format12Hour = (timeStr) => {
    if (!timeStr) return '';
    const [hours, minutes] = timeStr.split(':');
    let h = parseInt(hours);
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${minutes} ${ampm}`;
};

// Helper to inject Cloudinary resizing parameters
const optimizeCloudinaryUrl = (url, width = 200, height = 200) => {
    if (!url || !url.includes('cloudinary.com')) return url;
    // Check if it already has transformations
    if (url.includes('/upload/v')) {
        return url.replace('/upload/', `/upload/w_${width},h_${height},c_fill,q_auto,f_auto/`);
    }
    return url;
};

const Dashboard = () => {
    const navigate = useNavigate();
    const { profile, loading: profileLoading } = useStudent();
    const [studentId, setStudentId] = useState('');
    const location = useLocation();

    const studentName = profile?.name || '';
    const isRegistered = profile?.isRegistered || false;
    const [isAlreadyMarked, setIsAlreadyMarked] = useState(false);

    // Meal State
    const [currentMeal, setCurrentMeal] = useState({ type: 'Meal', icon: Utensils, greeting: 'Hungry?' });

    const [allTimings, setAllTimings] = useState([]);

    useEffect(() => {
        const fetchTimings = async () => {
            try {
                const token = getToken();
                const res = await axios.get(`${API_BASE_URL}/meal/active-meal`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                
                if (res.data.success) {
                    setAllTimings(res.data.allTimings);
                    const active = res.data.active;
                    
                    const config = {
                        breakfast: { icon: Coffee, greeting: 'Ready for Breakfast?' },
                        lunch: { icon: Soup, greeting: 'Time for Lunch!' },
                        snacks: { icon: Sandwich, greeting: 'Evening Snacks?' },
                        dinner: { icon: Pizza, greeting: 'Dinner is served!' }
                    };

                    if (active) {
                        setCurrentMeal({ 
                            type: active.mealType.charAt(0).toUpperCase() + active.mealType.slice(1), 
                            icon: config[active.mealType].icon, 
                            greeting: config[active.mealType].greeting,
                            timing: `${format12Hour(active.startTime)} - ${format12Hour(active.endTime)}`
                        });
                    } else {
                        setCurrentMeal({ type: 'Meal', icon: Utensils, greeting: 'Hungry?', timing: 'Closed' });
                    }
                }
            } catch (error) {
                console.error("Failed to fetch meal timings", error);
            }
        };
        fetchTimings();
        const interval = setInterval(fetchTimings, 60000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        if (location.state?.loginSuccess) {
            toast.success("Login Successful!", {
                duration: 3000,
                id: 'login-success'
            });
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [location, navigate]);

    useEffect(() => {
        const token = getToken();
        const sid = getStudentId();
        if (!token) { navigate('/'); return; }
        setStudentId(sid);
    }, [navigate]);

    const context = useOutletContext() || { isDesktop: window.innerWidth >= 768 };
    const { isDesktop } = context;

    const [isTimeValid, setIsTimeValid] = useState(true);
    const [timeMsg, setTimeMsg] = useState("");
    const [isLocationValid, setIsLocationValid] = useState(false);
    const [locationMsg, setLocationMsg] = useState("Detecting location...");
    const [targetGeo, setTargetGeo] = useState(null); 
    const [currentDist, setCurrentDist] = useState(null);
    const [gpsAccuracy, setGpsAccuracy] = useState(null);
    const [profileImageUrl, setProfileImageUrl] = useState(() => {
        return localStorage.getItem('studentProfilePicCache') || null;
    });

    const [hostelData, setHostelData] = useState(null);

    useEffect(() => {
        const fetchHostelAndAttendance = async () => {
            try {
                const token = getToken();
                const sid = getStudentId();
                if (!sid || !token || !profile || !profile.hostelId) return;

                const hostelId = profile.hostelId;
                
                // Fetch fresh hostel data for specifically THIS hostel (Optimized for Scalability & Load)
                const schemasRes = await axios.get(`${API_BASE_URL}/schemas/getHostel/${hostelId}?t=${Date.now()}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                const myHostel = schemasRes.data.hostel;
                
                // Update cache for offline fallback
                if (myHostel) {
                    localStorage.setItem('hostelSchemasCache', JSON.stringify({
                        data: [myHostel],
                        timestamp: Date.now()
                    }));
                    setHostelData(myHostel);
                }

                if (myHostel) {
                    if (myHostel.geoCoordinates && myHostel.geoCoordinates.latitude) {
                        setTargetGeo(myHostel.geoCoordinates);
                    } else {
                        setIsLocationValid(true);
                        setLocationMsg("GPS Ignored");
                        setTargetGeo(null);
                    }

                    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
                    const cachedMarked = localStorage.getItem('last_attendance_date');
                    
                    if (cachedMarked === todayStr) {
                        setIsAlreadyMarked(true);
                    } else {
                        try {
                            const historyRes = await axios.get(`${API_BASE_URL}/attendance/history/${sid}`, {
                                headers: { 'Authorization': `Bearer ${getToken()}` }
                            });
                            const marked = historyRes.data && Array.isArray(historyRes.data) ? historyRes.data.some(r => r.date === todayStr) : false;
                            setIsAlreadyMarked(marked);
                            if (marked) localStorage.setItem('last_attendance_date', todayStr);
                        } catch (err) {
                            console.warn("Failed to fetch attendance history", err.message);
                        }
                    }
                } else {
                    setIsTimeValid(true);
                    setIsLocationValid(true);
                    setLocationMsg("Hostel Details Not Found");
                }
            } catch (error) {
                console.error("Validation failed", error.message);
            }
        };

        if (profile) {
            // DEFER heavy logic to allow LCP paint first
            const timeout = setTimeout(fetchHostelAndAttendance, 500);
            return () => {
                clearTimeout(timeout);
            };
        }
    }, [profile]);

    useEffect(() => {
        const validateTimeLocally = () => {
            if (!hostelData) return;
            
            const start = hostelData.attendanceStartTime || "00:00";
            const end = hostelData.attendanceEndTime || "23:59";
            const nowIST = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));

            const updateDateWithTime = (timeStr) => {
                if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return new Date();
                const [h, m] = timeStr.split(':');
                const d = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
                d.setHours(parseInt(h) || 0, parseInt(m) || 0, 0, 0);
                return d;
            };

            const startTime = updateDateWithTime(start);
            const endTime = updateDateWithTime(end);

            if (nowIST >= startTime && nowIST <= endTime) {
                setIsTimeValid(true);
                setTimeMsg("");
            } else {
                setIsTimeValid(false);
                const formatT = (date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
                setTimeMsg(`Attendance Time: ${formatT(startTime)} - ${formatT(endTime)}`);
            }
        };

        if (hostelData) {
            validateTimeLocally();
            const interval = setInterval(validateTimeLocally, 30000);
            return () => clearInterval(interval);
        }
    }, [hostelData]);

    useEffect(() => {
        const fetchProfileImage = async () => {
            const sid = getStudentId();
            if (!sid) return;
            try {
                const token = getToken();
                const res = await axios.get(`${API_BASE_URL}/upload/getImage/${sid}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.data && res.data.imageExist) {
                    setProfileImageUrl(res.data.imagePath);
                    localStorage.setItem('studentProfilePicCache', res.data.imagePath);
                } else {
                    setProfileImageUrl(null);
                    localStorage.removeItem('studentProfilePicCache');
                }
            } catch (err) {
                console.error("Failed to fetch profile image", err.message);
            }
        };
        fetchProfileImage();
    }, []);

    useEffect(() => {
        if (!targetGeo) return;
        let watchId = null;
        const options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };
        watchId = navigator.geolocation.watchPosition(
            (position) => {
                const dist = getDistanceFromLatLonInMeters(position.coords.latitude, position.coords.longitude, targetGeo.latitude, targetGeo.longitude);
                setCurrentDist(Math.floor(dist));
                
                const radius = targetGeo.radius || 200;
                setIsLocationValid(dist <= radius);
                setGpsAccuracy(position.coords.accuracy);
                
                if (dist <= radius) {
                    setLocationMsg("");
                } else {
                    setLocationMsg(`You are out of range (${Math.floor(dist)}m). Go closer to hostel.`);
                }
            },
            (error) => {
                setIsLocationValid(false);
                let msg = "Location error";
                if (error.code === 1) msg = "Access Denied (Check Permission)";
                else if (error.code === 2) msg = "Pos Unavailable (Check Settings)";
                else if (error.code === 3) msg = "Location Timeout";
                setLocationMsg(msg);
            },
            options
        );
        return () => { if (watchId) navigator.geolocation.clearWatch(watchId); };
    }, [targetGeo]);

    const [marquee, setMarquee] = useState({ text: '', isEnabled: false });

    useEffect(() => {
        const fetchMarquee = async () => {
            try {
                const cachedMarquee = sessionStorage.getItem('marqueeCache');
                if (cachedMarquee) setMarquee(JSON.parse(cachedMarquee));
                const token = getToken();
                const res = await axios.get(`${API_BASE_URL}/marquee`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.data) {
                    setMarquee(res.data);
                    sessionStorage.setItem('marqueeCache', JSON.stringify(res.data));
                }
            } catch (error) {
                console.error("Failed to fetch marquee", error.message);
            }
        };
        fetchMarquee();
    }, []);

    const [bannerUrl, setBannerUrl] = useState('/foodbanner.webp');
    const [attendUrl, setAttendUrl] = useState('/attendance_banner.webp');
    const [helpUrl, setHelpUrl] = useState('/help_char.webp');

    useEffect(() => {
        const loadImages = async () => {
            // We use standard caching for critical LCP images (banner, attend)
            // but keep IndexedDB for larger/dynamic help assets if needed
            const help = await getCachedImage('/help_char.webp');
            if (help) setHelpUrl(help);
        };
        loadImages();
    }, []);

    return (
        <div style={{
            flex: 1, overflowY: 'auto', width: '100%', maxWidth: '1200px',
            margin: '0 auto', padding: '16px 20px', fontFamily: "'Poppins', sans-serif"
        }}>
            {/* Notification Bar - Fixed Height Wrapper to prevent CLS */}
            <div style={{ minHeight: marquee.isEnabled && marquee.text ? '68px' : '0px' }}>
                {marquee.isEnabled && marquee.text && (
                    <div style={{
                        width: '100%', height: '44px', color: '#C4B5FD', padding: '0 16px',
                        fontWeight: '500', fontSize: '13px', overflow: 'hidden', marginBottom: '24px',
                        display: 'flex', alignItems: 'center', background: '#0B1020',
                        borderTop: '1px solid #1C2236', borderBottom: '1px solid #1C2236',
                        borderRadius: '8px', userSelect: 'none', gap: '12px'
                    }}>
                        <Megaphone size={18} color="#3b82f6" style={{ flexShrink: 0 }} />
                        <div style={{ flex: 1, overflow: 'hidden', display: 'flex' }}>
                            <div className="marquee-content" style={{ animationDuration: '10s' }}>
                                <span>{marquee.text} &nbsp; • &nbsp; </span>
                                <span>{marquee.text} &nbsp; • &nbsp; </span>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', marginBottom: '24px', padding: '0 4px', gap: '16px' }}>
                <div style={{
                    width: '52px', height: '52px', borderRadius: '14px',
                    background: '#1e293b', // Stable background to prevent shift
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '20px', fontWeight: '600', color: '#FFFFFF', overflow: 'hidden',
                    border: '1.5px solid rgba(255,255,255,0.1)',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
                    flexShrink: 0
                }}>
                    {profileImageUrl ? (
                        <img 
                            src={optimizeCloudinaryUrl(profileImageUrl, 150, 150)} 
                            alt="Profile" 
                            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'top' }} 
                        />
                    ) : (
                        studentName ? studentName.charAt(0).toUpperCase() : <User size={24} />
                    )}
                </div>
                <div style={{ minWidth: '150px' }}>
                    <p style={{ color: '#FFFFFF', fontSize: '14px', marginBottom: '2px', fontWeight: '500', opacity: 0.9 }}>Welcome back,</p>
                    <h1 style={{ fontSize: '28px', margin: 0, fontWeight: '700', color: '#FFFFFF', letterSpacing: '0.5px', height: '36px' }}>
                        {studentName ? studentName.split(' ')[0].toUpperCase() : (profileLoading ? '...' : 'STUDENT')}
                    </h1>
                </div>
            </div>

            {/* Preload LCP Image */}
            {attendUrl && <img src={attendUrl} style={{ display: 'none' }} fetchpriority="high" alt="LCP Preload" />}

            <div style={{ maxWidth: '850px', margin: '0 auto' }}>
                
                <div className="desktop-grid-2" style={{ marginBottom: '24px' }}>
                {/* COMPACT MEAL HUB CARD */}
                <div 
                    onClick={() => navigate('/food')}
                    className="meal-hub-card"
                    style={{
                        backgroundColor: '#0B1020',
                        borderRadius: '24px', padding: '16px 20px', marginBottom: '20px', cursor: 'pointer',
                        position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center',
                        justifyContent: 'space-between', boxShadow: '0 15px 30px rgba(0,0,0,0.3)',
                        minHeight: '100px', border: '1px solid rgba(255,255,255,0.1)',
                        aspectRatio: '16/7' // Fix CLS: Reserve space immediately
                    }}
                >
                    {/* High-Performance Image Layer */}
                    <img 
                        src={optimizeCloudinaryUrl(bannerUrl, 800, 400)} 
                        alt="" 
                        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.5, zIndex: 1 }} 
                    />
                    <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(rgba(0,0,0,0.2), rgba(0,0,0,0.5))', zIndex: 1 }}></div>

                    <div style={{ position: 'relative', zIndex: 2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                            <currentMeal.icon size={16} color="#ff85c0" />
                            <span style={{ fontSize: '11px', fontWeight: '900', color: '#ff85c0', letterSpacing: '2px', textTransform: 'uppercase' }}>
                                {currentMeal.type} {currentMeal.timing && `(${currentMeal.timing})`}
                            </span>
                        </div>
                        <div style={{ height: '1.6rem' }}> {/* Stable height for greeting */}
                            <h2 style={{ fontSize: '1.3rem', fontWeight: '900', color: '#FFFFFF', margin: 0, textShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>{currentMeal.greeting}</h2>
                        </div>
                        <p style={{ fontSize: '0.8rem', color: 'rgba(255,255,255,0.9)', marginTop: '2px', fontWeight: '600' }}>
                            {currentMeal.timing === 'Closed' ? 'Canteen is closed' : 'Tap to scan QR'}
                        </p>
                    </div>

                    <div className="pulse-btn" style={{
                        width: '52px', height: '52px', borderRadius: '50%', background: '#F472B6',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 0 15px rgba(244, 114, 182, 0.4)', position: 'relative', zIndex: 2
                    }}>
                        <Utensils size={24} color="white" />
                        <div className="pulse-ring"></div>
                    </div>

                    {/* Decorative Background Icon */}
                    <Utensils size={120} style={{ position: 'absolute', right: '-20px', top: '-20px', color: 'white', opacity: 0.03, transform: 'rotate(-15deg)', zIndex: 1 }} />
                </div>

                {/* Check-in Card / Face Registration Card */}
                <div onClick={() => {
                    if (!isRegistered) navigate('/register-face');
                    else if (isAlreadyMarked) toast.success("Attendance already marked!");
                    else if (!isTimeValid) toast.error(timeMsg || "Attendance is currently closed");
                    else if (!isLocationValid) toast.error(locationMsg || "Please wait for location verification");
                    else navigate('/attendance');
                }} style={{ cursor: 'pointer' }}>
                    <div className="checkin-card" style={{
                        backgroundColor: !isRegistered ? '#1e1b4b' : isAlreadyMarked ? '#064e3b' : '#1e293b',
                        borderRadius: '28px', padding: '24px', display: 'flex', flexDirection: 'column',
                        minHeight: '180px', marginBottom: '24px', position: 'relative', overflow: 'hidden',
                        boxShadow: '0 20px 50px -12px rgba(0,0,0,0.5)', 
                        border: !isRegistered ? '2px solid #6366f1' : isAlreadyMarked ? '2px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(255,255,255,0.06)',
                        aspectRatio: '16/9' // Fix CLS: Reserve space immediately
                    }}>
                        {/* LCP Critical Image Layer */}
                        <img 
                            src={optimizeCloudinaryUrl(attendUrl, 800, 400)} 
                            alt="" 
                            fetchpriority="high"
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: !isRegistered ? 0.4 : 0.7, zIndex: 1 }} 
                        />
                        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(rgba(0,0,0,0.2), rgba(0,0,0,0.6))', zIndex: 1 }}></div>

                        <div style={{ position: 'relative', zIndex: 2, height: '100%', display: 'flex', flexDirection: 'column' }}>


                            {!isRegistered ? (
                                <div style={{ background: 'rgba(239, 68, 68, 0.2)', width: 'fit-content', padding: '6px 16px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>
                                    <ScanFace size={14} color="#fca5a5" />
                                    <span style={{ fontSize: '12px', fontWeight: '800', color: "#fca5a5", letterSpacing: '1px' }}>ACTION REQUIRED</span>
                                </div>
                            ) : (
                                <div style={{ background: isLocationValid ? 'rgba(34, 197, 94, 0.4)' : 'rgba(153, 27, 27, 0.6)', width: 'fit-content', padding: '6px 16px', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px', border: '1px solid rgba(255,255,255,0.1)' }}>
                                    <MapPin size={14} color="white" />
                                    <span style={{ fontSize: '12px', fontWeight: '600', color: "#FFFFFF" }}>{targetGeo ? (isLocationValid ? "In Range" : "Out of Range") : "GPS Ignored"}</span>
                                </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 'auto' }}>
                                <div>
                                    <h2 style={{ color: '#FFFFFF', margin: 0, fontSize: '1.75rem', fontWeight: '800' }}>
                                        {!isRegistered ? "Setup Face" : isAlreadyMarked ? "Done" : "Check-in"}
                                    </h2>
                                    <p style={{ color: '#FFFFFF', margin: 0, fontSize: '0.875rem', fontWeight: '600', opacity: 0.9 }}>
                                        {!isRegistered ? "Register your face to start attendance" : isAlreadyMarked ? "Attendance Marked Successfully" : (!isTimeValid ? "Check-in closed" : "Take a photo to mark attendance")}
                                    </p>
                                </div>
                                <div style={{ 
                                    background: isAlreadyMarked ? '#10B981' : '#FFFFFF', 
                                    borderRadius: '18px', width: '60px', height: '60px', 
                                    display: isRegistered ? 'flex' : 'none', alignItems: 'center', justifyContent: 'center', 
                                    boxShadow: '0 8px 20px rgba(0,0,0,0.4)' 
                                }}>
                                    {isAlreadyMarked ? <CheckCircle size={32} color="white" /> : <ScanFace size={28} color="#1e293b" />}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>

                {/* Quick Actions Grid (Food Hub Removed) */}
                <div style={{ marginBottom: '40px' }}>
                    <h3 style={{ color: '#FFFFFF', margin: '0 0 20px 4px', fontSize: '16px', fontWeight: '600' }}>Quick Actions</h3>
                    <div className="quick-actions-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px' }}>
                        {[
                            { to: '/roomies', icon: Users, label: 'Roomies', color: '#22D3EE' },
                            { to: '/leave', icon: FileText, label: 'Apply Leave', color: '#3b82f6' },
                            { to: '/history', icon: Clock, label: 'History', color: '#FACC15' },
                            { to: '/incharge', icon: Shield, label: 'Incharges', color: '#22C55E' },
                            { to: '/complaint', icon: AlertCircle, label: 'Complaint Box', color: '#EF4444' },
                            { to: '/announcement', icon: Megaphone, label: 'Announcements', color: '#F97316' },
                            { to: '/fees-cost', icon: IndianRupee, label: 'Fees Cost', color: '#10B981' },
                            { to: '/last-request', icon: Activity, label: 'Last Request', color: '#06B6D4' }
                        ].map((action, index) => (
                            <Link key={index} to={action.to} style={{ textDecoration: 'none' }}>
                                <div className="action-card" style={{
                                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                                    padding: '14px 4px', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.5)',
                                    backdropFilter: 'blur(12px)', border: '1px solid rgba(255, 255, 255, 0.1)',
                                    minHeight: '110px', textAlign: 'center', boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.37)'
                                }}>
                                    <action.icon size={26} color={action.color} style={{ filter: `drop-shadow(0 0 8px ${action.color}66)`, marginBottom: '10px' }} />
                                    <span style={{ color: '#FFFFFF', fontWeight: '600', fontSize: '11px', opacity: 0.9 }}>{action.label}</span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>

                {/* STABLE HELP CARD */}
                <div style={{
                    background: '#0B1220', border: '1px solid #1E293B', borderRadius: '24px', padding: '24px',
                    position: 'relative', overflow: 'hidden', display: 'flex', minHeight: '160px', marginTop: '24px',
                    boxShadow: '0 10px 25px rgba(0,0,0,0.3)'
                }}>
                    <div style={{ flex: 1, position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingRight: '80px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                            <div style={{ width: '40px', height: '40px', background: 'rgba(30, 41, 59, 0.5)', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <Shield size={20} color="#3b82f6" />
                            </div>
                            <h3 style={{ color: '#FFFFFF', margin: 0, fontSize: '18px', fontWeight: '700' }}>Need Help?</h3>
                        </div>
                        <p style={{ color: '#FFFFFF', margin: '0 0 20px 0', fontSize: '14px', fontWeight: '500', opacity: 0.9 }}>We're here to assist you</p>
                        <button onClick={() => navigate('/incharge')}
                            style={{ 
                                background: 'transparent', border: 'none',
                                color: '#FFFFFF', fontSize: '14px', fontWeight: '600',
                                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px',
                                width: 'fit-content', padding: '0'
                            }}
                        >
                            Contact Warden <ChevronRight size={18} />
                        </button>
                    </div>
                    <div style={{ position: 'absolute', right: '10px', bottom: '10px', width: '180px', height: '180px', background: 'radial-gradient(circle, rgba(168, 85, 247, 0.15) 0%, rgba(11, 18, 32, 0) 70%)', zIndex: 0, borderRadius: '50%' }}></div>
                    <div style={{ position: 'absolute', right: '-15px', bottom: '-55px', width: '210px', height: '210px', zIndex: 1, display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                        <img 
                            src={helpUrl} 
                            alt="Help Character" 
                            width="210"
                            height="210"
                            loading="lazy"
                            style={{ width: '100%', height: '100%', objectFit: 'contain', filter: 'drop-shadow(0 0 25px rgba(168, 85, 247, 0.35))' }} 
                        />
                    </div>
                </div>
            </div>

            <style>{`
                .marquee-content { display: flex; white-space: nowrap; animation: marquee 10s linear infinite; }
                @keyframes marquee { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }
                .action-card:hover { background: #1e293b !important; transform: translateY(-2px); }
                .pulse-ring {
                    position: absolute; width: 100%; height: 100%; border-radius: 50%;
                    border: 4px solid #F472B6; animation: pulse 2s infinite;
                }
                @keyframes pulse { 0% { transform: scale(1); opacity: 0.8; } 100% { transform: scale(1.6); opacity: 0; } }
                @media (max-width: 640px) {
                    .quick-actions-grid { grid-template-columns: repeat(4, 1fr) !important; gap: 6px !important; }
                    .action-card { min-height: 90px !important; }
                    .action-card span { font-size: 8.5px !important; }
                }
                @media (min-width: 768px) {
                    .desktop-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
                    .meal-hub-card { height: 100% !important; min-height: 240px !important; margin-bottom: 0 !important; aspect-ratio: auto !important; }
                    .checkin-card { height: 100% !important; min-height: 240px !important; margin-bottom: 0 !important; aspect-ratio: auto !important; }
                }
            `}</style>
        </div>
    );
};

export default Dashboard;
