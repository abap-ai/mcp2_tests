REPORT zmcp2_schema_bench.

PARAMETERS p_width TYPE i DEFAULT 200.
PARAMETERS p_depth TYPE i DEFAULT 10.
PARAMETERS p_iter  TYPE i DEFAULT 100.
PARAMETERS p_ddic  TYPE abap_bool AS CHECKBOX DEFAULT abap_true.

CLASS lcl_benchmark DEFINITION FINAL.
  PUBLIC SECTION.
    CLASS-METHODS run
      IMPORTING width      TYPE i
                depth      TYPE i
                iterations TYPE i
                with_ddic  TYPE abap_bool
      RAISING zcx_mcp2_ajson_error zcx_mcp2_ddic_error.

  PRIVATE SECTION.
    CLASS-METHODS build_schema
      IMPORTING width TYPE i depth TYPE i
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

    CLASS-METHODS build_instance
      IMPORTING width TYPE i depth TYPE i
      RETURNING VALUE(result) TYPE REF TO zif_mcp2_ajson
      RAISING zcx_mcp2_ajson_error.

    CLASS-METHODS write_result
      IMPORTING label TYPE string elapsed TYPE i iterations TYPE i.
ENDCLASS.


CLASS lcl_benchmark IMPLEMENTATION.
  METHOD run.
    DATA start TYPE i.
    DATA finish TYPE i.
    DATA schema TYPE REF TO zif_mcp2_ajson.

    GET RUN TIME FIELD start.
    DO iterations TIMES.
      schema = build_schema( width = width depth = depth ).
    ENDDO.
    GET RUN TIME FIELD finish.
    write_result( label = `Build schema` elapsed = finish - start iterations = iterations ) ##NO_TEXT.

    GET RUN TIME FIELD start.
    DO iterations TIMES.
      DATA(wire) = schema->stringify( ).
    ENDDO.
    GET RUN TIME FIELD finish.
    write_result( label = `Serialize schema` elapsed = finish - start iterations = iterations ) ##NO_TEXT.

    DATA(instance) = build_instance( width = width depth = depth ).
    DATA(validator) = NEW zcl_mcp2_schema_validator( schema ).
    GET RUN TIME FIELD start.
    DO iterations TIMES.
      IF validator->validate( instance ) = abap_false.
        zcx_mcp2_ajson_error=>raise( `Benchmark instance unexpectedly failed validation` ) ##NO_TEXT.
      ENDIF.
    ENDDO.
    GET RUN TIME FIELD finish.
    write_result( label = `Validate instance` elapsed = finish - start iterations = iterations ) ##NO_TEXT.

    IF with_ddic = abap_true.
      GET RUN TIME FIELD start.
      DO iterations TIMES.
        DATA(ddic_schema) = NEW zcl_mcp2_schema_builder_ddic(
          structure_name = `ZMCP2_SERVERS` )->to_json( ).
      ENDDO.
      GET RUN TIME FIELD finish.
      write_result( label = `Build DDIC schema` elapsed = finish - start iterations = iterations ) ##NO_TEXT.
    ENDIF.

    WRITE: / `Schema bytes`, strlen( wire ) ##NO_TEXT.
  ENDMETHOD.

  METHOD build_schema.
    DATA builder TYPE REF TO zcl_mcp2_schema_builder.
    builder = NEW zcl_mcp2_schema_builder( additional_properties = abap_false ).
    DO width TIMES.
      DATA(name) = |field_{ sy-index }|.
      IF sy-index MOD 2 = 0.
        builder->add_integer( name = name minimum = 0 maximum = 1000000 ).
      ELSE.
        builder->add_string( name = name max_length = 80 pattern = `^[A-Za-z0-9 ]*$` ).
      ENDIF.
    ENDDO.
    DO depth TIMES.
      builder->begin_object( name = |level_{ sy-index }| required = abap_true
                             additional_properties = abap_false ).
    ENDDO.
    builder->add_string( name = `leaf` required = abap_true pattern = `^done$` ).
    DO depth TIMES.
      builder->end_object( ).
    ENDDO.
    result = builder->to_json( ).
  ENDMETHOD.

  METHOD build_instance.
    result = zcl_mcp2_ajson=>create_empty( ).
    DO width TIMES.
      DATA(path) = |/field_{ sy-index }|.
      IF sy-index MOD 2 = 0.
        result->set_integer( iv_path = path iv_val = sy-index ).
      ELSE.
        result->set_string( iv_path = path iv_val = |value { sy-index }| ).
      ENDIF.
    ENDDO.
    DATA(deep_path) = ``.
    DO depth TIMES.
      deep_path = |{ deep_path }/level_{ sy-index }|.
    ENDDO.
    result->set_string( iv_path = |{ deep_path }/leaf| iv_val = `done` ).
  ENDMETHOD.

  METHOD write_result.
    DATA average TYPE f.
    average = elapsed / iterations.
    WRITE: / label, 28 `total us`, elapsed, 50 `avg us`, average DECIMALS 2 ##NO_TEXT.
  ENDMETHOD.
ENDCLASS.


START-OF-SELECTION.
  IF p_width < 0 OR p_width > 2000 OR p_depth < 0 OR p_depth > 50
     OR p_iter < 1 OR p_iter > 10000.
    MESSAGE `Use width 0..2000, depth 0..50, and iterations 1..10000` TYPE 'E' ##NO_TEXT.
  ENDIF.

  WRITE: / `MCP2 schema benchmark`, / `Width`, p_width, `Depth`, p_depth, `Iterations`, p_iter ##NO_TEXT.
  TRY.
      lcl_benchmark=>run( width      = p_width
                          depth      = p_depth
                          iterations = p_iter
                          with_ddic  = p_ddic ).
    CATCH zcx_mcp2_ajson_error INTO DATA(ajson_error).
      MESSAGE ajson_error->get_text( ) TYPE 'E'.
    CATCH zcx_mcp2_ddic_error INTO DATA(ddic_error).
      MESSAGE ddic_error->get_text( ) TYPE 'E'.
  ENDTRY.
