import unittest
from jobDraft import JobDraftFields


class JobDraftFieldsTests(unittest.TestCase):
    def test_defaults_remain_none(self):
        draft = JobDraftFields()
        self.assertEqual(
            draft.to_frontend_fields(),
            {
                "title": None,
                "location": None,
                "employmentType": None,
                "workArrangement": None,
                "salaryMin": None,
                "salaryMax": None,
                "deadline": None,
                "skills": None,
            },
        )
        self.assertFalse(draft.should_generate_description)

    def test_cleans_fields_and_deduplicates_skills(self):
        draft = JobDraftFields.model_validate(
            {
                "title": "  Full Stack Intern  ",
                "location": "Casablanca",
                "employment_type": "INTERNSHIP",
                "work_arrangement": "HYBRID",
                "salary_min": 2500,
                "salary_max": 3500,
                "deadline": "2027-01-02",
                "skills": [
                    {"name": "Java", "is_required": True},
                    {"name": "java", "is_required": False},
                    {"name": "React", "is_required": True},
                ],
                "should_generate_description": True,
            }
        )
        fields = draft.to_frontend_fields()
        self.assertEqual(fields["title"], "Full Stack Intern")
        self.assertEqual(fields["deadline"], "2027-01-02T23:59")
        self.assertEqual(
            fields["skills"],
            [
                {"name": "Java", "isRequired": True},
                {"name": "React", "isRequired": True},
            ],
        )

    def test_drops_inverted_salary_and_bad_deadline(self):
        draft = JobDraftFields.model_validate(
            {"salary_min": 40000, "salary_max": 20000, "deadline": "not-a-date"}
        )
        fields = draft.to_frontend_fields()
        self.assertIsNone(fields["salaryMin"])
        self.assertIsNone(fields["salaryMax"])
        self.assertIsNone(fields["deadline"])


if __name__ == "__main__":
    unittest.main()
