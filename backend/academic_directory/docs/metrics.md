# Строки импорта оценок

`AcademicDirectory.Imports` создаёт .NET Meter с монотонным счётчиком `portal_directory_grade_import_rows`. Единица измерения — строка ведомости. Метка outcome принимает created, updated, unchanged или rejected. Первые три исхода фиксируются после коммита, повтор с тем же ключом и файлом возвращает квитанцию без прироста. Rejected учитывает первую найденную некорректную строку данных в отклонённом файле. Ошибка заголовка или сети не увеличивает число принятых строк.

Для панели администратора после подключения экспортёра используйте `sum by (outcome) (increase(portal_directory_grade_import_rows_total[1d]))`. Локально запустите `dotnet counters monitor --process-id <PID> --counters AcademicDirectory.Imports` и [пример импорта](commands.md) после создания исходной оценки. Ожидается created=1, updated=1. При повторе исходные значения сохраняются. Имя ряда при экспорте зависит от настроек экспортёра.

Интеграционный тест Grades_ConcurrentImportsAndCrud_CheckOwnershipRevisionAndAtomicity подписывается через MeterListener. Для отклонённой строки, двух конкурирующих повторов и повторной загрузки с другим ключом он проверяет суммарно created=1, updated=1, unchanged=2, rejected=1.
