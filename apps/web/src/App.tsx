import { BrowserRouter, Routes, Route } from "react-router-dom";
import TeacherDashboard from "./pages/TeacherDashboard";
import TeacherGameStudio from "./pages/TeacherGameStudio";
import StudentLogin from "./pages/StudentLogin";
import StudentDashboard from "./pages/StudentDashboard";

import NotFound from "./pages/NotFound";
import SignIn from "./pages/SignIn";
import { RequireTeacher } from "./auth/RequireTeacher";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Teacher pages: signed-in teachers only (RequireTeacher sends others to /signin). */}
        <Route path="/" element={<RequireTeacher><TeacherDashboard /></RequireTeacher>} />
        <Route path="/teacher/games" element={<RequireTeacher><TeacherGameStudio /></RequireTeacher>} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/class/:className" element={<StudentLogin />} />
        <Route path="/class/:className/dashboard" element={<StudentDashboard />} />
        {/* Catch-all for 404s/Bad Links */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
