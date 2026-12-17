import unittest
from jobDraft import JobDraftFields


class JobDraftFieldsTests(unittest.TestCase):
    def test_nullable_fields_preserve_none(self):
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

    def test_sanitizes_enums_salaries_deadline_and_skills(self):
        draft = JobDraftFields.model_validate(
            {
                "title": "  Senior Backend Engineer  ",
                "location": "Casablanca",
                "employment_type": "full-time",
                "work_arrangement": "onsite",
                "salary_min": "20,000",
                "salary_max": 30000,
                "deadline": "2027-03-15",
                "skills": [
                    {"name": "Go", "is_required": True},
                    {"name": "go", "is_required": False},
                    {"name": "   ", "is_required": True},
                    {"name": "PostgreSQL", "is_required": False},
                ],
                "should_generate_description": True,
            }
        )
        fields = draft.to_frontend_fields()
        self.assertEqual(fields["title"], "Senior Backend Engineer")
        self.assertEqual(fields["employmentType"], "FULL_TIME")
        self.assertEqual(fields["workArrangement"], "ON_SITE")
        self.assertEqual(fields["salaryMin"], 20000)
        self.assertEqual(fields["salaryMax"], 30000)
        self.assertEqual(fields["deadline"], "2027-03-15T23:59")
        self.assertEqual(
            fields["skills"],
            [
                {"name": "Go", "isRequired": True},
                {"name": "PostgreSQL", "isRequired": False},
            ],
        )

    def test_rejects_inverted_salary_and_invalid_values(self):
        draft = JobDraftFields.model_validate(
            {
                "employment_type": "UNKNOWN",
                "work_arrangement": "SOMEWHERE",
                "salary_min": 40000,
                "salary_max": 20000,
                "deadline": "not-a-date",
            }
        )
        fields = draft.to_frontend_fields()
        self.assertIsNone(fields["employmentType"])
        self.assertIsNone(fields["workArrangement"])
        self.assertIsNone(fields["salaryMin"])
        self.assertIsNone(fields["salaryMax"])
        self.assertIsNone(fields["deadline"])


if __name__ == "__main__":
    unittest.main()
