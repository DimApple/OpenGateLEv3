// Public outbound links only; no third-party video content is bundled.
export const LESSON_CATEGORIES = ['Screenwriting', 'Directing', 'Cinematography', 'Lighting', 'Pre-production', 'Production', 'Post-production', 'Courses'] as const;
export type LessonCategory = typeof LESSON_CATEGORIES[number];
export interface FilmLesson { title: string; category: LessonCategory; url: string; kind: 'Video' | 'Video course' | 'Video guide' | 'Channel'; }
export const FILM_LESSONS: FilmLesson[] = [
  {title:'Anatomy of a screenplay',category:'Screenwriting',url:'https://www.youtube.com/watch?v=6PLSJBTzaGw',kind:'Video'},
  {title:'Three-act structure',category:'Screenwriting',url:'https://www.youtube.com/watch?v=tvqjp1CxxD8',kind:'Video'},
  {title:'Screenplay formatting course',category:'Screenwriting',url:'https://www.studiobinder.com/tutorials/write/how-to-format-screenplay/',kind:'Video course'},
  {title:'Blocking and staging',category:'Directing',url:'https://www.youtube.com/watch?v=o-4rk3T8PbQ',kind:'Video'},
  {title:'Film blocking techniques',category:'Directing',url:'https://www.youtube.com/watch?v=9AGaECt9j4g',kind:'Video'},
  {title:'Shot sizes',category:'Cinematography',url:'https://www.youtube.com/watch?v=AyML8xuKfoc',kind:'Video'},
  {title:'Camera framing',category:'Cinematography',url:'https://www.youtube.com/watch?v=qQNiqzuXjoM',kind:'Video'},
  {title:'Camera movement',category:'Cinematography',url:'https://www.youtube.com/watch?v=IiyBo-qLDeM',kind:'Video'},
  {title:'Camera lenses',category:'Cinematography',url:'https://www.youtube.com/watch?v=uSslqR3DuK8',kind:'Video'},
  {title:'Focus and depth of field',category:'Cinematography',url:'https://www.studiobinder.com/blog/types-of-camera-focus-in-film/',kind:'Video guide'},
  {title:'Camera shots and angles',category:'Cinematography',url:'https://www.studiobinder.com/blog/ultimate-guide-to-camera-shots/',kind:'Video guide'},
  {title:'Film coverage',category:'Cinematography',url:'https://www.studiobinder.com/blog/film-coverage/',kind:'Video guide'},
  {title:'Cinematic lighting and equipment',category:'Lighting',url:'https://www.youtube.com/watch?v=r2nD_knsNrc',kind:'Video'},
  {title:'Film lighting guide',category:'Lighting',url:'https://www.studiobinder.com/blog/film-lighting/',kind:'Video guide'},
  {title:'The pre-production process',category:'Pre-production',url:'https://www.youtube.com/watch?v=U6I1tMgjW-I',kind:'Video'},
  {title:'Shot listing course',category:'Pre-production',url:'https://www.studiobinder.com/tutorials/visualize/intro-to-shot-list/',kind:'Video course'},
  {title:'Filling out a shot list',category:'Pre-production',url:'https://www.youtube.com/watch?v=HAEzko2ef1g',kind:'Video'},
  {title:'Production scheduling',category:'Pre-production',url:'https://www.studiobinder.com/tutorials/breakdown/intro-to-scheduling/',kind:'Video course'},
  {title:'Creating storyboards',category:'Pre-production',url:'https://www.studiobinder.com/blog/how-to-make-storyboard/',kind:'Video guide'},
  {title:'Storyboard composition',category:'Pre-production',url:'https://www.studiobinder.com/blog/storyboard-composition-techniques/',kind:'Video guide'},
  {title:'The production process',category:'Production',url:'https://www.youtube.com/watch?v=puF9CkvmJt0',kind:'Video'},
  {title:'Production stages',category:'Production',url:'https://www.studiobinder.com/blog/stages-of-film-production/',kind:'Video guide'},
  {title:'Call sheet preparation',category:'Production',url:'https://www.studiobinder.com/blog/setting-up-a-call-sheet-for-success/',kind:'Video guide'},
  {title:'Editing a scene',category:'Post-production',url:'https://www.youtube.com/watch?v=FVR8zz8ci2k',kind:'Video'},
  {title:'The post-production process',category:'Post-production',url:'https://www.youtube.com/watch?v=qKPHNWEV5_o',kind:'Video'},
  {title:'Online film school',category:'Courses',url:'https://www.studiobinder.com/online-film-school/',kind:'Video course'},
  {title:'Making It: from pre-production to post',category:'Courses',url:'https://www.studiobinder.com/tutorials/plan/making-it/',kind:'Video course'},
  {title:'StudioBinder video channel',category:'Courses',url:'https://www.youtube.com/@StudioBinder',kind:'Channel'},
  {title:'StudioBinder Academy',category:'Courses',url:'https://www.studiobinder.com/tutorials/',kind:'Video course'},
];
export function filterFilmLessons(query: string, category: LessonCategory | 'All') {
  const q = query.trim().toLowerCase();
  return FILM_LESSONS.filter(lesson => (category === 'All' || category === lesson.category) && `${lesson.title} ${lesson.category} ${lesson.kind} StudioBinder`.toLowerCase().includes(q));
}
