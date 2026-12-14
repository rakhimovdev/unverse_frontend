import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import axios from '../../Api/Axios';
import FormField from '../../components/forms/FormField';
import { computeLessonSchedule, shiftDateKey } from '../../utils/lessonSchedule';
import './SelectT.css';

const emptySectionOptions = { reading: [], listening: [], writing: [] };

const resolveTestLabel = (section, item = {}) => {
    if (section === 'reading') return item.name || 'Reading test';
    if (section === 'listening') return item.title || 'Listening test';
    return item.task1Topic || item.task2Topic || item.topic || 'Writing task';
};

const ReadingIcon = () => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 4h6a4 4 0 0 1 4 4v12a4 4 0 0 0-4-4H2z" />
        <path d="M22 4h-6a4 4 0 0 0-4 4v12a4 4 0 0 1 4-4h6z" />
    </svg>
);

const ListeningIcon = () => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z" />
        <path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
    </svg>
);

const WritingIcon = () => (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" />
    </svg>
);

const ClockIcon = () => (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
    </svg>
);

const sectionMeta = {
    reading: { label: 'Reading testi', placeholder: 'Reading testini tanlang', Icon: ReadingIcon },
    listening: { label: 'Listening testi', placeholder: 'Listening testini tanlang', Icon: ListeningIcon },
    writing: { label: 'Writing testi', placeholder: 'Writing testini tanlang', Icon: WritingIcon },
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
    const [toast, setToast] = useState(null);
    const [touched, setTouched] = useState({});
    const [autoFilled, setAutoFilled] = useState({});
    const toastId = useRef(0);
    // A lesson opened from a group is already fixed, so nothing is auto-filled there.
    const autoFillEnabled = !homeworkContext && !homeworkEditor;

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

    useEffect(() => {
        if (!toast) return undefined;
        const timer = setTimeout(() => setToast(null), 4000);
        return () => clearTimeout(timer);
    }, [toast]);

    const showToast = (text, type) => {
        toastId.current += 1;
        setToast({ id: toastId.current, text, type });
    };

    const canSubmit = useMemo(() => {
        return Boolean(
            form.title?.trim() &&
            form.groupId &&
            form.lessonDate &&
            form.lessonTime &&
            (form.readingTestId || form.listeningTestId || form.writingTestId)
        );
    }, [form]);

    const missingRequirements = useMemo(() => {
        const missing = [];
        if (!form.title?.trim()) missing.push('vazifa nomi');
        if (!homeworkContext && !homeworkEditor && !form.groupId) missing.push('guruh');
        if (!form.lessonDate) missing.push('dars sanasi');
        if (!homeworkContext && !homeworkEditor && !form.lessonTime) missing.push('dars vaqti');
        if (!(form.readingTestId || form.listeningTestId || form.writingTestId)) missing.push('kamida bitta test');
        return missing;
    }, [form, homeworkContext, homeworkEditor]);

    const missingHint = missingRequirements.length
        ? `To'ldirish kerak: ${missingRequirements.join(', ')}.`
        : '';

    const handleChange = (event) => {
        const { name, value } = event.target;
        const nextTouched = { ...touched, [name]: true };
        const nextAutoFilled = { ...autoFilled, [name]: false };
        const nextForm = { ...form, [name]: value };

        if (autoFillEnabled) {
            const group = groups.find((item) => String(item.id) === String(nextForm.groupId));

            if (name === 'groupId' && group) {
                // New group selected: prefill the lesson/due fields the teacher has not edited.
                const schedule = computeLessonSchedule(group.day, group.time);
                ['lessonDate', 'lessonTime', 'dueDate', 'dueTime'].forEach((field) => {
                    if (!schedule[field] || touched[field]) return;
                    nextForm[field] = schedule[field];
                    nextAutoFilled[field] = true;
                });
            } else if (name === 'lessonDate') {
                // Lesson date moved by hand: due date follows, one week later.
                const schedule = computeLessonSchedule(group?.day, group?.time);
                const dueTime = schedule.lessonTime || nextForm.lessonTime;
                if (!nextForm.lessonDate) {
                    if (!touched.dueDate) {
                        nextForm.dueDate = '';
                        nextAutoFilled.dueDate = false;
                    }
                    if (!touched.dueTime) {
                        nextForm.dueTime = '';
                        nextAutoFilled.dueTime = false;
                    }
                } else {
                    if (!touched.dueDate) {
                        nextForm.dueDate = shiftDateKey(nextForm.lessonDate, 7);
                        nextAutoFilled.dueDate = true;
                    }
                    if (!touched.dueTime && dueTime) {
                        nextForm.dueTime = dueTime;
                        nextAutoFilled.dueTime = true;
                    }
                }
            }
        }

        setTouched(nextTouched);
        setAutoFilled(nextAutoFilled);
        setForm(nextForm);
    };

    const autoBadge = (field) => (
        autoFilled[field] ? <span className="selectt-auto-badge">avto</span> : null
    );

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!canSubmit) {
            showToast("Barcha majburiy maydonlarni to'ldiring. Kamida bitta section tanlang.", 'error');
            return;
        }

        setSubmitting(true);
        setToast(null);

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
            showToast('Uyga vazifa muvaffaqiyatli tayinlandi.', 'success');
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
            setAutoFilled((prev) => ({ ...prev, dueDate: false, dueTime: false }));
        } catch (error) {
            showToast(error.response?.data?.message || 'Uyga vazifa yaratishda xatolik yuz berdi.', 'error');
        } finally {
            setSubmitting(false);
        }
    };

    const sectionFields = [
        { key: 'reading', options: sectionOptions.reading, value: form.readingTestId, name: 'readingTestId' },
        { key: 'listening', options: sectionOptions.listening, value: form.listeningTestId, name: 'listeningTestId' },
        { key: 'writing', options: sectionOptions.writing, value: form.writingTestId, name: 'writingTestId' },
    ];

    const lessonDay = homeworkContext?.lessonDay || homeworkEditor?.lessonDay;
    const lessonTime = homeworkContext?.lessonTime || homeworkEditor?.lessonTime;
    const returnPath = homeworkContext?.returnPath || homeworkEditor?.returnPath || '/guruhlar';

    return (
        <div className="selectt-page">
            {toast && (
                <div className={`selectt-toast selectt-toast--${toast.type}`} role="status" aria-live="polite">
                    <span className="selectt-toast__icon" aria-hidden="true">{toast.type === 'success' ? '✓' : '!'}</span>
                    <span>{toast.text}</span>
                </div>
            )}

            {(homeworkContext || homeworkEditor) && (
                <header className="selectt-context">
                    <Link className="selectt-back" to={returnPath}>← Darsga qaytish</Link>
                    <div className="selectt-context__row">
                        <h1 className="selectt-context__title">
                            {editingAssignment ? 'Vazifani tahrirlash' : 'Uyga vazifa'}
                        </h1>
                        {(lessonDay || lessonTime) && (
                            <span className="selectt-info-badge">
                                <ClockIcon />
                                {[lessonDay, lessonTime].filter(Boolean).join(' · ')}
                            </span>
                        )}
                    </div>
                </header>
            )}

            {!homeworkContext && (
                <nav className="selectt-tabs" aria-label="Test turi">
                    <button type="button" onClick={() => setSelectedType('reading')} className={`selectt-tab${selectedType === 'reading' ? ' is-active' : ''}`} aria-pressed={selectedType === 'reading'}>Reading</button>
                    <button type="button" onClick={() => setSelectedType('listening')} className={`selectt-tab${selectedType === 'listening' ? ' is-active' : ''}`} aria-pressed={selectedType === 'listening'}>Listening</button>
                    <button type="button" onClick={() => setSelectedType('writing')} className={`selectt-tab${selectedType === 'writing' ? ' is-active' : ''}`} aria-pressed={selectedType === 'writing'}>Writing</button>
                    <button type="button" onClick={() => setSelectedType('homework')} className={`selectt-tab${selectedType === 'homework' ? ' is-active' : ''}`} aria-pressed={selectedType === 'homework'}>Homework</button>
                </nav>
            )}

            {selectedType === 'reading' && (
                <section className="selectt-card selectt-panel">
                    <h2 className="selectt-panel__title">Reading testi</h2>
                    <p className="selectt-panel__text">Mavjud reading konstruktori orqali yangi IELTS reading testi yarating.</p>
                    <Link className="selectt-panel__link" to="/solving">Reading yuklashni ochish</Link>
                </section>
            )}

            {selectedType === 'listening' && (
                <section className="selectt-card selectt-panel">
                    <h2 className="selectt-panel__title">Listening testi</h2>
                    <p className="selectt-panel__text">Listening test fayli va savollarini listening formasi orqali yuklang.</p>
                    <Link className="selectt-panel__link" to="/listening">Listening yuklashni ochish</Link>
                </section>
            )}

            {selectedType === 'writing' && (
                <section className="selectt-card selectt-panel">
                    <h2 className="selectt-panel__title">Writing topshirig‘i</h2>
                    <p className="selectt-panel__text">O‘quvchilar uchun IELTS writing topshiriqlarini yarating yoki boshqaring.</p>
                    <Link className="selectt-panel__link" to="/writing">Writing yuklashni ochish</Link>
                </section>
            )}

            {selectedType === 'homework' && (
                <form className="selectt-card selectt-form" onSubmit={handleSubmit}>
                    <section className="selectt-section">
                        <header className="selectt-section__head">
                            <h2 className="selectt-section__title">Vazifa haqida</h2>
                            <p className="selectt-section__desc">Vazifa nomi va o‘quvchilar uchun ko‘rsatmalarni kiriting.</p>
                        </header>

                        <div className="selectt-fields">
                            <FormField id="title" label="Vazifa nomi" required>
                                <input
                                    id="title"
                                    className="form-control"
                                    name="title"
                                    value={form.title}
                                    onChange={handleChange}
                                    placeholder="Masalan: 3-dars uyga vazifasi"
                                    required
                                />
                            </FormField>

                            <FormField id="instructions" label="Yo'riqnoma">
                                <textarea
                                    id="instructions"
                                    className="form-control"
                                    name="instructions"
                                    value={form.instructions}
                                    onChange={handleChange}
                                    rows={4}
                                    placeholder="O‘quvchilar nimalarni bajarishi kerak?"
                                />
                            </FormField>

                            <FormField id="extraInfo" label="Qo'shimcha ma'lumot">
                                <textarea
                                    id="extraInfo"
                                    className="form-control"
                                    name="extraInfo"
                                    value={form.extraInfo}
                                    onChange={handleChange}
                                    rows={4}
                                    placeholder="Qo‘shimcha izoh yoki eslatma"
                                />
                            </FormField>

                            {!homeworkContext && !homeworkEditor && (
                                <FormField id="groupId" label="Guruh" required>
                                    <select
                                        id="groupId"
                                        className="form-control"
                                        name="groupId"
                                        value={form.groupId}
                                        onChange={handleChange}
                                        required
                                    >
                                        <option value="">Guruhni tanlang</option>
                                        {groups.map((group) => (
                                            <option key={group.id} value={group.id}>
                                                {group.name} ({group.studentCount} o‘quvchi)
                                            </option>
                                        ))}
                                    </select>
                                </FormField>
                            )}
                        </div>
                    </section>

                    <section className="selectt-section">
                        <header className="selectt-section__head">
                            <h2 className="selectt-section__title">Vaqt</h2>
                            <p className="selectt-section__desc">Dars vaqti va topshirish muddatini belgilang.</p>
                        </header>

                        <div className="selectt-grid">
                            <FormField
                                id="lessonDate"
                                label={<>{'Dars sanasi'} {autoBadge('lessonDate')}</>}
                                required
                            >
                                <input
                                    id="lessonDate"
                                    className="form-control"
                                    type="date"
                                    name="lessonDate"
                                    value={form.lessonDate}
                                    onChange={handleChange}
                                    required
                                />
                            </FormField>

                            {homeworkContext || homeworkEditor ? (
                                <FormField id="lessonTimeInfo" label="Dars vaqti">
                                    <span className="selectt-info-badge selectt-info-badge--field">
                                        <ClockIcon />
                                        {[lessonDay, lessonTime].filter(Boolean).join(' · ') || 'Kiritilmagan'}
                                    </span>
                                </FormField>
                            ) : (
                                <FormField
                                    id="lessonTime"
                                    label={<>{'Dars vaqti'} {autoBadge('lessonTime')}</>}
                                    required
                                >
                                    <input
                                        id="lessonTime"
                                        className="form-control"
                                        type="time"
                                        name="lessonTime"
                                        value={form.lessonTime}
                                        onChange={handleChange}
                                        required
                                    />
                                </FormField>
                            )}

                            <FormField
                                id="dueDate"
                                label={<>{'Topshirish sanasi (ixtiyoriy)'} {autoBadge('dueDate')}</>}
                            >
                                <input
                                    id="dueDate"
                                    className="form-control"
                                    type="date"
                                    name="dueDate"
                                    value={form.dueDate}
                                    onChange={handleChange}
                                />
                            </FormField>

                            <FormField
                                id="dueTime"
                                label={<>{'Topshirish vaqti (ixtiyoriy)'} {autoBadge('dueTime')}</>}
                            >
                                <input
                                    id="dueTime"
                                    className="form-control"
                                    type="time"
                                    name="dueTime"
                                    value={form.dueTime}
                                    onChange={handleChange}
                                />
                            </FormField>
                        </div>
                    </section>

                    <section className="selectt-section">
                        <header className="selectt-section__head">
                            <h2 className="selectt-section__title">Testlar</h2>
                            <p className="selectt-section__desc">Kamida bitta test tanlang — Reading, Listening yoki Writing.</p>
                        </header>

                        <div className="selectt-test-cards">
                            {sectionFields.map(({ key, options, value, name }) => {
                                const { label, placeholder, Icon } = sectionMeta[key];
                                return (
                                    <div className="selectt-test-card" key={key}>
                                        <span className="selectt-test-card__icon" aria-hidden="true"><Icon /></span>
                                        <FormField id={name} label={label}>
                                            <select
                                                id={name}
                                                className="form-control"
                                                name={name}
                                                value={value}
                                                onChange={handleChange}
                                                disabled={loadingOptions}
                                            >
                                                <option value="">
                                                    {loadingOptions ? 'Yuklanmoqda...' : placeholder}
                                                </option>
                                                {options.map((item) => (
                                                    <option key={item._id || item.id} value={item._id || item.id}>
                                                        {resolveTestLabel(key, item)}
                                                    </option>
                                                ))}
                                            </select>
                                        </FormField>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    <div
                        className={`selectt-submit${!canSubmit ? ' selectt-submit--disabled' : ''}`}
                        aria-describedby={missingHint ? 'selectt-missing-hint' : undefined}
                    >
                        <button type="submit" className="selectt-submit__btn" disabled={!canSubmit || submitting}>
                            {submitting ? 'Saqlanmoqda...' : editingAssignment ? 'O‘zgarishlarni saqlash' : 'Vazifani tayinlash'}
                        </button>
                        {missingHint && !submitting && (
                            <span className="selectt-submit__tooltip" id="selectt-missing-hint" role="tooltip">
                                {missingHint}
                            </span>
                        )}
                    </div>
                </form>
            )}
        </div>
    );
}

export default SelectT;
