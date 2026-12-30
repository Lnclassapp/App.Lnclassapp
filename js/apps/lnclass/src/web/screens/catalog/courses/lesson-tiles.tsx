import { coursesPath, type LessonsPage, type StudentLessonRow } from "#contracts/catalog/courses.ts"
import { LessonTile } from "./lesson-tile.tsx"
import { NextPage } from "./next-page.tsx"

type LessonTilesProps = { page: LessonsPage<StudentLessonRow>; material: string; q: string | undefined; nested?: boolean }

/** `catalog/courses/_lesson_tiles` : une page de tuiles, quatre par ligne, puis la suivante. */
export function LessonTiles({ page: { rows, page, pages }, material, q, nested = false }: LessonTilesProps) {
  const next = page + 1
  return (
    <>
      <ul id={nested ? `lesson_tiles_page_${page}` : "lesson_tiles"} className="grid grid-cols-4 gap-x-1 gap-y-5 px-2 pt-4 pb-3">
        {rows.map((course) => (
          <LessonTile key={course.slug} course={course} />
        ))}
      </ul>
      {page < pages && (
        <NextPage<LessonsPage<StudentLessonRow>>
          frame="courses"
          number={next}
          href={coursesPath({ material, page: next, ...(q && { q }) })}
          className="block"
          variant="ghost"
        >
          {(following) => <LessonTiles page={following} material={material} q={q} nested />}
        </NextPage>
      )}
    </>
  )
}
