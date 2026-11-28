import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from '../../Api/Axios';
import './SelectT.css';

const emptySectionOptions = { reading: [], listening: [], writing: [] };

const resolveTestLabel = (section, item = {}) => {
    if (section === 'reading') return item.name || 'Reading test';
    if (section === 'listening') return item.title || 'Listening test';
    return item.task1Topic || item.task2Topic || item.topic || 'Writing task';
};

function SelectT() {
    const location = useLocation();
    const navigate = useNavigate();
    const homeworkContext = location.state?.homeworkContext;
    const homeworkEditor = location.state?.homeworkEditor;
    const editingAssignment = homeworkEditor?.assignment;
    const [selectedType, setSelectedType] = useState(homeworkContext || homeworkEditor ? 'homework' : 'reading');
    const [groups, setGroups] = useState([]);
    const [sectionOptions, setSectionOptions] = useState(emptySectionOptions);
    const [loadingOptions, setLoadingOptions] = useState(true);
    const [form, setForm] = useState({
        title: '',
        instructions: '',
        extraInfo: '',
        groupId: homeworkEditor?.groupId || homeworkContext?.groupId || '',
        lessonDate: '',
        lessonTime: homeworkEditor?.lessonTime || homeworkContext?.lessonTime || '',
        dueDate: '',
        dueTime: '',
        readingTestId: '',
        listeningTestId: '',
        writingTestId: '',
    });
    const [submitting, setSubmitting] = useState(false);
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (!editingAssignment) return;
        setSelectedType('homework');
        setForm({
            title: editingAssignment.title || '',
            instructions: editingAssignment.instructions || '',
            extraInfo: editingAssignment.extraInfo || '',
            groupId: homeworkEditor.groupId || '',
            lessonDate: editingAssignment.lessonDate || '',
            lessonTime: homeworkEditor.lessonTime || editingAssignment.lessonTime || '',
            dueDate: editingAssignment.dueDate || '',
            dueTime: editingAssignment.dueTime || '',
            readingTestId: editingAssignment.readingTestId || '',
            listeningTestId: editingAssignment.listeningTestId || '',
            writingTestId: editingAssignment.writingTestId || '',
        });
    }, [editingAssignment, homeworkEditor]);

    useEffect(() => {
        const loadGroups = async () => {
            try {
                const response = await axios.get('/teacher/groups');
                const nextGroups = response.data || [];
                setGroups(nextGroups);
                if (nextGroups[0]) {
                    setForm((prev) => (prev.groupId ? prev : { ...prev, groupId: nextGroups[0].id }));
                }
            } catch (error) {
                console.error(error);
            }
        };

        const loadSectionOptions = async () => {
            try {
                setLoadingOptions(true);
                const [readingRes, listeningRes, writingRes] = await Promise.all([
                    axios.get('/test/all', { params: { summary: 1 } }),
                    axios.get('/testl/all', { params: { summary: 1 } }),
                    axios.get('/posts/all')
                ]);

                setSectionOptions({
                    reading: readingRes.data || [],
                    listening: listeningRes.data || [],
                    writing: writingRes.data || [],
                });
            } catch (error) {
                console.error(error);
                setSectionOptions(emptySectionOptions);
            } finally {
                setLoadingOptions(false);
            }
        };

        loadGroups();
        loadSectionOptions();
    }, []);

    const canSubmit = useMemo(() => {
        return Boolean(
            form.title?.trim() &&
            form.groupId &&
            form.lessonDate &&
            form.lessonTime &&
            (form.readingTestId || form.listeningTestId || form.writingTestId)
        );
    }, [form]);

    const handleChange = (event) => {
        const { name, value } = event.target;
        setForm((prev) => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!canSubmit) {
            setMessage("Barcha majburiy maydonlarni to'ldiring. Kamida bitta section tanlang.");
            return;
        }

        setSubmitting(true);
        setMessage('');

        try {
            const homeworkPayload = {
                ...form,
                ...((homeworkContext || homeworkEditor) ? {
                    groupId: homeworkContext?.groupId || homeworkEditor?.groupId,
                    groupName: homeworkContext?.groupName || homeworkEditor?.groupName,
                    lessonDay: homeworkContext?.lessonDay || homeworkEditor?.lessonDay,
                    lessonTime: homeworkContext?.lessonTime || homeworkEditor?.lessonTime,
                } : {}),
                title: form.title.trim(),
                instructions: form.instructions.trim(),
                extraInfo: form.extraInfo.trim(),
                readingTestId: form.readingTestId || '',
                listeningTestId: form.listeningTestId || '',
                writingTestId: form.writingTestId || '',
            };

            if (editingAssignment?.id) {
                await axios.put(`/teacher/homework/${encodeURIComponent(editingAssignment.id)}`, homeworkPayload);
                navigate(homeworkEditor.returnPath || '/guruhlar');
                return;
            }

            await axios.post('/teacher/homework', homeworkPayload);
            setMessage('Uyga vazifa muvaffaqiyatli tayinlandi.');
            setForm((prev) => ({
                ...prev,
                title: '',
                instructions: '',
                extraInfo: '',
                dueDate: '',
                dueTime: '',
                readingTestId: '',
                listeningTestId: '',
                writingTestId: '',
            }));
        } catch (error) {
            setMessage(error.response?.data?.message || 'Uyga vazifa yaratishda xatolik yuz berdi.');
        } finally {
            setSubmitting(false);
        }
    };

    const sectionFields = [
        { key: 'reading', label: 'Reading', options: sectionOptions.reading, value: form.readingTestId, name: 'readingTestId' },
        { key: 'listening', label: 'Listening', options: sectionOptions.listening, value: form.listeningTestId, name: 'listeningTestId' },
        { key: 'writing', label: 'Writing', options: sectionOptions.writing, value: form.writingTestId, name: 'writingTestId' },
    ];

    return (
        <div className="t_select" style={{ maxWidth: 900, margin: '32px auto', padding: '0 20px' }}>
            {(homeworkContext || homeworkEditor) && (
                <div style={{ marginBottom: 20 }}>
                    <Link to={homeworkContext?.returnPath || homeworkEditor?.returnPath || '/guruhlar'} style={{ color: 'var(--u-ink)' }}>← Darsga qaytish</Link>
                    <h2>{editingAssignment ? 'Homeworkni tahrirlash' : 'Homework'}: {homeworkContext?.lessonDay || homeworkEditor?.lessonDay} · {homeworkContext?.lessonTime || homeworkEditor?.lessonTime}</h2>
                </div>
            )}
            {!homeworkContext && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
                <button type="button" onClick={() => setSelectedType('reading')} className={selectedType === 'reading' ? 'active' : ''}>Reading</button>
                <button type="button" onClick={() => setSelectedType('listening')} className={selectedType === 'listening' ? 'active' : ''}>Listening</button>
                <button type="button" onClick={() => setSelectedType('writing')} className={selectedType === 'writing' ? 'active' : ''}>Writing</button>
                <button type="button" onClick={() => setSelectedType('homework')} className={selectedType === 'homework' ? 'active' : ''}>Homework</button>
            </div>}

            {selectedType === 'reading' && (
                <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 16, padding: 24 }}>
                    <h3 style={{ marginTop: 0 }}>Reading test</h3>
                    <p style={{ color: '#4b5563' }}>Create a new IELTS-style reading test using the existing reading builder.</p>
                    <a href="/solving" style={{ display: 'inline-block', padding: '10px 16px', background: '#1f7a8c', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 700 }}>Open Reading Upload</a>
                </div>
            )}

            {selectedType === 'listening' && (
                <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 16, padding: 24 }}>
                    <h3 style={{ marginTop: 0 }}>Listening test</h3>
                    <p style={{ color: '#4b5563' }}>Upload a listening test file and questions from the listening test form.</p>
                    <Link to="/listening" style={{ display: 'inline-block', padding: '10px 16px', background: '#1f7a8c', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 700 }}>Open Listening Upload</Link>
                </div>
            )}

            {selectedType === 'writing' && (
                <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 16, padding: 24 }}>
                    <h3 style={{ marginTop: 0 }}>Writing task</h3>
                    <p style={{ color: '#4b5563' }}>Create or manage IELTS writing tasks for students.</p>
                    <a href="/writing" style={{ display: 'inline-block', padding: '10px 16px', background: '#1f7a8c', color: '#fff', borderRadius: 10, textDecoration: 'none', fontWeight: 700 }}>Open Writing Upload</a>
                </div>
            )}

            {selectedType === 'homework' && (
                <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
                    <div>
                        <label htmlFor="title">Homework title</label>
                        <input id="title" name="title" value={form.title} onChange={handleChange} required />
                    </div>

                    <div>
                        <label htmlFor="instructions">Instructions</label>
                        <textarea id="instructions" name="instructions" value={form.instructions} onChange={handleChange} rows={4} />
                    </div>

                    <div>
                        <label htmlFor="extraInfo">Extra information</label>
                        <textarea id="extraInfo" name="extraInfo" value={form.extraInfo} onChange={handleChange} rows={4} />
                    </div>

                    {!homeworkContext && !homeworkEditor && <div>
                        <label htmlFor="groupId">Group</label>
                        <select id="groupId" name="groupId" value={form.groupId} onChange={handleChange} required>
                            <option value="">Group tanlang</option>
                            {groups.map((group) => (
                                <option key={group.id} value={group.id}>
                                    {group.name} ({group.studentCount} student)
                                </option>
                            ))}
                        </select>
                    </div>}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                        <div>
                            <label htmlFor="lessonDate">Lesson date</label>
                            <input id="lessonDate" type="date" name="lessonDate" value={form.lessonDate} onChange={handleChange} required />
                        </div>
                        {homeworkContext || homeworkEditor ? (
                            <div>
                                <label>Lesson day and time</label>
                                <div>{homeworkContext?.lessonDay || homeworkEditor?.lessonDay} · {homeworkContext?.lessonTime || homeworkEditor?.lessonTime}</div>
                            </div>
                        ) : <div>
                            <label htmlFor="lessonTime">Lesson time</label>
                            <input id="lessonTime" type="time" name="lessonTime" value={form.lessonTime} onChange={handleChange} required />
                        </div>}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
                        <div>
                            <label htmlFor="dueDate">Due date (optional)</label>
                            <input id="dueDate" type="date" name="dueDate" value={form.dueDate} onChange={handleChange} />
                        </div>
                        <div>
                            <label htmlFor="dueTime">Due time (optional)</label>
                            <input id="dueTime" type="time" name="dueTime" value={form.dueTime} onChange={handleChange} />
                        </div>
                    </div>

                    <div style={{ display: 'grid', gap: 12 }}>
                        {sectionFields.map(({ key, label, options, value, name }) => (
                            <div key={key}>
                                <label htmlFor={name}>{label}</label>
                                <select id={name} name={name} value={value} onChange={handleChange} disabled={loadingOptions}>
                                    <option value="">{loadingOptions ? 'Yuklanmoqda...' : `${label} tanlang`}</option>
                                    {options.map((item) => (
                                        <option key={item._id || item.id} value={item._id || item.id}>
                                            {resolveTestLabel(key, item)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        ))}
                    </div>

                    {message && <div style={{ color: message.includes('muvaffaqiyatli') ? 'green' : '#b42318' }}>{message}</div>}

                    <button type="submit" disabled={!canSubmit || submitting}>
                        {submitting ? 'Saqlanmoqda...' : editingAssignment ? 'O‘zgarishlarni saqlash' : 'Homework tayinlash'}
                    </button>
                </form>
            )}
        </div>
    );
}

export default SelectT;
